/**
 * @file loan.audit.test.js
 * @description Loans audit fixes: eligibility on exit, start-month guard, withdrawal, reviewer names and
 * queue flags, schedule moved forward on late approval, payroll-credited loans, missed installments
 * caught up without overdrawing a slip, deleting an unpaid run leaves loans alone, prepayment vs an
 * approved-but-unpaid payroll, and ledger analytics.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { Loan } from '../src/models/loan.model.js';
import { MonthLock } from '../src/models/monthLock.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { Payslip } from '../src/models/payslip.model.js';
import { executeBatchPayrollCalculation } from '../src/modules/payroll/payrollProcessor.js';
import { PayrollService } from '../src/modules/payroll/payroll.service.js';
import { compileAmortizationSchedule, firstOpenPayrollMonth } from '../src/modules/loans/loanPolicy.js';
import { shiftMonth } from '../src/modules/loans/loanRecovery.js';

const ym = (n) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const PKR = (n) => n * 100;
const token = (u) => jwt.sign({ userId: u._id, email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const pendingSum = (loan) => loan.schedule.filter((s) => s.status === 'pending').reduce((a, s) => a + s.amount, 0);

describe('Loans audit', () => {
  let saUser, hrUser, sa, hr, ayan, noor, sara, dept, ayanEmp, saraEmp, zaraEmp;

  async function person(name, code, roleId, extra = {}) {
    const emp = await Employee.create({ employeeCode: code, name, email: `${code.toLowerCase()}@audit.test`, phone: '+923001112233', departmentId: dept._id, status: 'Active', joiningDate: new Date('2022-01-01'), ...extra });
    const user = await User.create({ email: emp.email, passwordHash: 'x', roles: [roleId], employeeId: emp._id, isActive: true });
    emp.userId = user._id;
    await emp.save();
    return { emp, user };
  }
  const salary = (employeeId, basic, hra) =>
    SalaryStructure.create({ employeeId, version: 1, status: 'active', effectiveFrom: new Date('2022-01-01'), currency: 'PKR', basicSalary: basic, houseRentAllowance: hra, grossSalary: basic + hra });
  const payroll = async (month) => {
    const [y, m] = month.split('-').map(Number);
    await PayrollRun.deleteMany({ year: y, month: m });
    await Payslip.deleteMany({ year: y, month: m });
    await MonthLock.deleteMany({ yearMonth: month });
    await MonthLock.create({ yearMonth: month, isLocked: true, lockedBy: saUser._id });
    return executeBatchPayrollCalculation({ month: m, year: y, actor: saUser });
  };

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI);
    await Promise.all([User, Role, Employee, Department, SalaryStructure, Loan, PayrollRun, Payslip, MonthLock].map((M) => M.deleteMany({})));

    const saRole = await Role.create({ name: 'Super Admin', isSystem: true, permissions: [{ action: 'manage', subject: 'all', scope: 'all' }] });
    const hrRole = await Role.create({
      name: 'HR Manager',
      isSystem: true,
      permissions: ['loan.view', 'loan.recommend', 'loan.approve', 'loan.prepay'].map((action) => ({ action, subject: 'Loan', scope: 'all' })).concat([{ action: 'loan.create', subject: 'Loan', scope: 'own' }])
    });
    const empRole = await Role.create({ name: 'Employee', isSystem: true, permissions: [{ action: 'loan.view', subject: 'Loan', scope: 'own' }, { action: 'loan.create', subject: 'Loan', scope: 'own' }] });
    dept = await Department.create({ name: 'Finance', code: 'FIN', status: 'active' });

    ({ user: saUser } = await person('Sana Admin', 'AUD-SA', saRole._id));
    ({ user: hrUser } = await person('Hira HR', 'AUD-HR', hrRole._id));
    let u;
    ({ emp: ayanEmp, user: u } = await person('Ayan Active', 'AUD-01', empRole._id));
    ayan = token(u);
    ({ user: u } = await person('Noor Notice', 'AUD-02', empRole._id, { status: 'Notice' }));
    noor = token(u);
    ({ emp: saraEmp, user: u } = await person('Sara Second', 'AUD-03', empRole._id));
    sara = token(u);
    ({ emp: zaraEmp } = await person('Zara Payroll', 'AUD-04', empRole._id));
    sa = token(saUser);
    hr = token(hrUser);

    for (const e of await Employee.find({})) await salary(e._id, PKR(60000), PKR(40000));
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('blocks someone on notice and a deduction month payroll can no longer reach', async () => {
    const elig = await request(app).get('/api/v1/loans/my-eligibility').set('Authorization', `Bearer ${noor}`);
    expect(elig.body.data.canApplyLoan).toBe(false);
    expect(elig.body.data.blockedReason).toMatch(/notice period/);

    const onNotice = await request(app).post('/api/v1/loans').set('Authorization', `Bearer ${noor}`).send({ type: 'advance', amount: PKR(10000), repaymentTenureMonths: 1, effectiveStartMonth: ym(1), reason: 'Moving house costs' });
    expect(onNotice.status).toBe(422);

    const past = await request(app).post('/api/v1/loans').set('Authorization', `Bearer ${ayan}`).send({ type: 'advance', amount: PKR(10000), repaymentTenureMonths: 1, effectiveStartMonth: ym(-2), reason: 'Medical bill payment' });
    expect(past.status).toBe(422);
    expect(past.body.message).toMatch(/earliest/);
  });

  it('lets the applicant withdraw a pending request, once, and apply again', async () => {
    const created = await request(app).post('/api/v1/loans').set('Authorization', `Bearer ${ayan}`).send({ type: 'advance', amount: PKR(20000), repaymentTenureMonths: 2, effectiveStartMonth: ym(1), reason: 'School fee for children' });
    expect(created.status).toBe(201);
    const id = created.body.data._id;

    expect((await request(app).post(`/api/v1/loans/${id}/cancel`).set('Authorization', `Bearer ${sara}`).send({})).status).toBe(403);
    const done = await request(app).post(`/api/v1/loans/${id}/cancel`).set('Authorization', `Bearer ${ayan}`).send({ reason: 'Arranged elsewhere' });
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('cancelled');
    expect((await request(app).post(`/api/v1/loans/${id}/cancel`).set('Authorization', `Bearer ${ayan}`).send({})).status).toBe(409);

    const again = await request(app).post('/api/v1/loans').set('Authorization', `Bearer ${ayan}`).send({ type: 'advance', amount: PKR(15000), repaymentTenureMonths: 1, effectiveStartMonth: ym(1), reason: 'School fee for children' });
    expect(again.status).toBe(201);
  });

  it('flags what waits on the reviewer and names who decided', async () => {
    const list = await request(app).get('/api/v1/loans?status=pending_hr').set('Authorization', `Bearer ${hr}`);
    const mine = list.body.data.find((l) => l.employeeId.name === 'Ayan Active');
    expect(mine.awaitingYou).toBe(true);
    expect(mine.allowedDecisions).toEqual(['forward', 'reject']);

    await request(app).patch(`/api/v1/loans/${mine._id}/decide`).set('Authorization', `Bearer ${hr}`).send({ decision: 'forward', comments: 'Salary verified' }).expect(200);
    const detail = await request(app).get(`/api/v1/loans/${mine._id}`).set('Authorization', `Bearer ${sa}`);
    expect(detail.body.data.hrReview.reviewedBy.name).toBe('Hira HR');
    expect(detail.body.data.permissions.decisions).toEqual(['approve', 'reject']);

    // The applicant sees no reviewer actions, only that they can no longer withdraw once decided
    const own = await request(app).get(`/api/v1/loans/${mine._id}`).set('Authorization', `Bearer ${ayan}`);
    expect(own.body.data.permissions.decisions).toEqual([]);
    expect(own.body.data.permissions.canCancel).toBe(true);
  });

  it('moves the schedule forward when approval comes after the first deduction month', async () => {
    const late = await Loan.create({
      loanId: 'LN-AUD-LATE', employeeId: saraEmp._id, type: 'loan', amount: PKR(30000), repaymentTenureMonths: 3, monthlyInstallment: PKR(10000),
      remainingBalance: PKR(30000), reason: 'Approved late', status: 'pending_admin', effectiveStartMonth: ym(-3), schedule: compileAmortizationSchedule(PKR(30000), 3, ym(-3))
    });
    const res = await request(app).patch(`/api/v1/loans/${late._id}/decide`).set('Authorization', `Bearer ${sa}`).send({ decision: 'approve', comments: 'Approved', disbursementMethod: 'bank_transfer', disbursementReference: 'IBFT-778' });
    expect(res.status).toBe(200);
    const floor = await firstOpenPayrollMonth();
    expect(res.body.data.effectiveStartMonth).toBe(floor);
    expect(res.body.data.schedule.map((s) => s.dueMonth)).toEqual([floor, shiftMonth(floor, 1), shiftMonth(floor, 2)]);
    expect(res.body.data.disbursement).toMatchObject({ status: 'disbursed', reference: 'IBFT-778' });
  });

  it('pays a payroll-credited loan through the next payslip before recovering anything', async () => {
    const floor = await firstOpenPayrollMonth();
    const loan = await Loan.create({
      loanId: 'ADV-AUD-PAY', employeeId: zaraEmp._id, type: 'advance', amount: PKR(20000), repaymentTenureMonths: 2, monthlyInstallment: PKR(10000),
      remainingBalance: PKR(20000), reason: 'Credit with salary', status: 'pending_admin', effectiveStartMonth: floor, schedule: compileAmortizationSchedule(PKR(20000), 2, floor)
    });
    const approved = await request(app).patch(`/api/v1/loans/${loan._id}/decide`).set('Authorization', `Bearer ${sa}`).send({ decision: 'approve', comments: 'Approved', disbursementMethod: 'payroll_addition' });
    expect(approved.body.data.disbursement.status).toBe('pending');
    expect(approved.body.data.effectiveStartMonth).toBe(shiftMonth(floor, 1)); // never recovered in the month it is paid

    // Not paid out yet, so it cannot be prepaid
    expect((await request(app).post(`/api/v1/loans/${loan._id}/prepay`).set('Authorization', `Bearer ${sa}`).send({ amount: PKR(1000), paymentMethod: 'cash', reference: 'CASH-1' })).status).toBe(409);

    const run = await payroll(floor);
    const slip = await Payslip.findOne({ payrollRunId: run._id, employeeId: zaraEmp._id });
    expect(slip.earnings.find((e) => e.category === 'loan_disbursement').amount).toBe(PKR(20000));
    expect(slip.deductions.some((d) => d.name.includes('ADV-AUD-PAY'))).toBe(false);

    run.status = 'approved';
    await run.save();
    await PayrollService.markPayrollPaid(run._id, saUser, { paymentMethod: 'bank_transfer', disbursementReference: 'RUN-1' });
    const after = await Loan.findById(loan._id);
    expect(after.disbursement.status).toBe('disbursed');
    expect(String(after.disbursement.payslipId)).toBe(String(slip._id));
  });

  it('catches up a missed installment without taking more than the slip can bear', async () => {
    const month = await firstOpenPayrollMonth();
    // 60k installments: one missed last month, one due now = 120k owed, more than a 100k gross slip can pay
    const loan = await Loan.create({
      loanId: 'LN-AUD-LATE2', employeeId: ayanEmp._id, type: 'loan', amount: PKR(180000), repaymentTenureMonths: 3, monthlyInstallment: PKR(60000),
      remainingBalance: PKR(180000), reason: 'Catch up', status: 'active', effectiveStartMonth: shiftMonth(month, -1), schedule: compileAmortizationSchedule(PKR(180000), 3, shiftMonth(month, -1))
    });

    const run = await payroll(month);
    const slip = await Payslip.findOne({ payrollRunId: run._id, employeeId: ayanEmp._id });
    const line = slip.deductions.find((d) => d.name.includes('LN-AUD-LATE2'));
    expect(line.amount).toBeGreaterThan(0);
    expect(line.amount).toBeLessThan(PKR(120000));
    expect(line.description).toMatch(/carried forward/);
    expect(slip.netPay).toBeGreaterThanOrEqual(0);
    expect(slip.totalDeductions).toBeLessThanOrEqual(slip.grossPay);

    run.status = 'approved';
    await run.save();
    await PayrollService.markPayrollPaid(run._id, saUser, { paymentMethod: 'bank_transfer', disbursementReference: 'RUN-2' });
    const paid = await Loan.findById(loan._id);
    expect(paid.remainingBalance).toBe(PKR(180000) - line.amount);
    expect(pendingSum(paid)).toBe(paid.remainingBalance); // the schedule still adds up
    expect(paid.schedule.filter((s) => String(s.payslipId) === String(slip._id)).reduce((a, s) => a + s.amount, 0)).toBe(line.amount);

    // A later run that is archived and deleted before payment must not touch the loan
    const next = await payroll(shiftMonth(month, 1));
    await PayrollService.deletePayrollRun(next._id, saUser);
    await PayrollService.permanentDeletePayrollRun(next._id, saUser);
    const untouched = await Loan.findById(loan._id);
    expect(untouched.remainingBalance).toBe(paid.remainingBalance);
  });

  it('refuses a prepayment that would collide with an approved payroll not yet paid', async () => {
    const month = await firstOpenPayrollMonth();
    const loan = await Loan.create({
      loanId: 'LN-AUD-PRE', employeeId: saraEmp._id, type: 'advance', amount: PKR(40000), repaymentTenureMonths: 2, monthlyInstallment: PKR(20000),
      remainingBalance: PKR(40000), reason: 'In flight', status: 'active', effectiveStartMonth: month, schedule: compileAmortizationSchedule(PKR(40000), 2, month)
    });
    const [y, m] = month.split('-').map(Number);
    const run = await PayrollRun.create({ month: m, year: y, status: 'approved', totalEmployees: 1, generatedBy: saUser._id, cycleStartDate: new Date(y, m - 1, 1), cycleEndDate: new Date(y, m, 0), payDate: new Date(y, m, 0) });
    await Payslip.create({
      payrollRunId: run._id, employeeId: saraEmp._id, month: m, year: y, status: 'approved', grossPay: PKR(100000), netPay: PKR(80000), totalDeductions: PKR(20000),
      earnings: [{ name: 'Basic', category: 'basic', amount: PKR(100000) }],
      deductions: [{ name: 'Salary Advance Recovery (LN-AUD-PRE)', category: 'advance', amount: PKR(20000) }]
    });

    const full = await request(app).post(`/api/v1/loans/${loan._id}/prepay`).set('Authorization', `Bearer ${sa}`).send({ amount: PKR(40000), paymentMethod: 'cash', reference: 'CASH-9' });
    expect(full.status).toBe(422);
    expect(full.body.message).toMatch(/approved payroll/);
    const rest = await request(app).post(`/api/v1/loans/${loan._id}/prepay`).set('Authorization', `Bearer ${sa}`).send({ amount: PKR(20000), paymentMethod: 'cash', reference: 'CASH-9' });
    expect(rest.status).toBe(200);
    expect(rest.body.data.remainingBalance).toBe(PKR(20000));
  });

  it('serves ledger analytics to company-wide viewers only', async () => {
    const res = await request(app).get('/api/v1/loans/ledger/analytics').set('Authorization', `Bearer ${hr}`);
    expect(res.status).toBe(200);
    expect(res.body.data.trend).toHaveLength(12);
    expect(res.body.data.upcoming).toHaveLength(6);
    expect(res.body.data.byDepartment[0].department).toBe('Finance');
    expect(res.body.data.statusCounts.cancelled).toBe(1);
    expect((await request(app).get('/api/v1/loans/ledger/analytics').set('Authorization', `Bearer ${ayan}`)).status).toBe(403);
  });
});
