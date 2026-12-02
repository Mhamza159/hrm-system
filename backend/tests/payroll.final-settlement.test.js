/**
 * Final settlement: built from live records (salary in effect, released payslips, leave balance,
 * notice, loans, claims), only for employees with an exit, one open settlement each, manual lines
 * need a reason, approval needs another person and complete clearance (or an override), and paying
 * settles the loans, claims and leave days exactly once. Employees see only their own final one.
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
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { Payslip } from '../src/models/payslip.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { Loan } from '../src/models/loan.model.js';
import { Expense } from '../src/models/expense.model.js';
import Resignation from '../src/models/resignation.model.js';
import Checklist from '../src/models/checklist.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const now = new Date();
const Y = now.getUTCFullYear();
const M = now.getUTCMonth(); // 0-based
const LWD = new Date(Date.UTC(Y, M, 14));
const DAY = 86_400_000;

describe('Final settlement', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_final_settlement'));
    await mongoose.connection.dropDatabase();
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const approver = await Role.create({ name: 'Payroll Approver', permissions: [{ action: 'payroll.approve', subject: 'Payroll', scope: 'all' }, { action: 'payroll.view', subject: 'Payroll', scope: 'all' }] });
    const lead = await Role.create({ name: 'Payroll Lead', permissions: [{ action: 'payroll.manage', subject: 'Payroll', scope: 'all' }, { action: 'payroll.approve', subject: 'Payroll', scope: 'all' }] });

    let n = 0;
    const person = async (name, roleIdValue, extra = {}, salary = { basic: 10000000, gross: 15000000 }) => {
      n += 1;
      const user = await User.create({ email: `fs${n}@fs.test`, passwordHash: 'x', roles: [roleIdValue] });
      const emp = await Employee.create({ employeeCode: `FS-${n}`, name, email: `fs${n}@fs.test`, phone: '03001234567', joiningDate: new Date('2022-01-10'), status: 'Active', userId: user._id, ...extra });
      user.employeeId = emp._id;
      await user.save();
      if (salary) await SalaryStructure.create({ employeeId: emp._id, effectiveFrom: new Date('2022-01-01'), basicSalary: salary.basic, houseRentAllowance: salary.gross - salary.basic, status: 'active' });
      return { user, emp, token: sign(user) };
    };
    t.hr = await person('Hamna HR', await roleId('HR Manager'));
    t.approver = await person('Asim Approver', approver._id);
    t.lead = await person('Laila Lead', lead._id);
    t.leaver = await person('Luqman Leaver', await roleId('Employee'), { status: 'Notice' });
    t.leaver2 = await person('Lubna Leaver', await roleId('Employee'), { status: 'Terminated' });
    t.active = await person('Ahmed Active', await roleId('Employee'));

    // Resigned 10 days before the last day against a 30-day notice
    await Resignation.create({ employeeId: t.leaver.emp._id, submissionDate: new Date(LWD - 10 * DAY), intendedLastWorkingDay: LWD, officialLastWorkingDay: LWD, status: 'accepted', noticePeriodDays: 30, decidedAt: new Date() });
    // Last month already paid; this month not
    const prevM = M === 0 ? 12 : M;
    const prevY = M === 0 ? Y - 1 : Y;
    const run = await PayrollRun.create({ month: prevM, year: prevY, status: 'paid', generatedBy: t.hr.user._id, cycleStartDate: new Date(Date.UTC(prevY, prevM - 1, 1)), cycleEndDate: new Date(Date.UTC(prevY, prevM, 0)), payDate: new Date() });
    await Payslip.create({ payrollRunId: run._id, employeeId: t.leaver.emp._id, month: prevM, year: prevY, status: 'paid', grossPay: 15000000, totalDeductions: 0, netPay: 15000000, earnings: [{ name: 'Basic', category: 'basic', amount: 15000000 }] });
    // 15 unused annual leave days
    const annual = await LeaveType.create({ name: 'Annual', code: 'AL', allocatedDaysPerYear: 20, defaultDays: 20, isPaid: true, isActive: true });
    t.annual = annual;
    await LeaveBalance.create({ employeeId: t.leaver.emp._id, year: Y, balances: [{ leaveTypeId: annual._id, allocatedDays: 20, usedDays: 5 }] });
    // An outstanding loan and an approved claim
    await Loan.collection.insertOne({ loanId: 'LN-77', employeeId: t.leaver.emp._id, type: 'loan', amount: 5000000, remainingBalance: 3000000, totalRepaid: 2000000, status: 'active', schedule: [{ dueMonth: '2099-01', amount: 3000000, status: 'pending' }], repayments: [], isDeleted: false });
    await Expense.collection.insertOne({ claimNumber: 'EXP-9', employeeId: t.leaver.emp._id, amount: 250000, approvedAmount: 250000, status: 'approved', approvalHistory: [], expenseDate: new Date() });
    // Exit clearance still open
    await Checklist.create({ employeeId: t.leaver.emp._id, type: 'offboarding', status: 'in_progress', progressPercent: 50, tasks: [{ title: 'Return laptop', category: 'it', roleAssignee: 'it_admin', completed: false }, { title: 'HR', category: 'hr', roleAssignee: 'hr', completed: true }] });
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  const auth = (who) => ({ Authorization: `Bearer ${who.token}` });
  const line = (s, code) => s.lines.find((l) => l.code === code);

  it('only employees with an exit can be settled, and the eligible list shows them with clearance', async () => {
    const res = await request(app).post('/api/v1/final-settlements').set(auth(t.hr)).send({ employeeId: String(t.active.emp._id) });
    expect(res.status).toBe(400);
    // a termination has no resignation to read the date from, so it must be given
    const noDate = await request(app).post('/api/v1/final-settlements').set(auth(t.hr)).send({ employeeId: String(t.leaver2.emp._id) });
    expect(noDate.status).toBe(400);
    expect(noDate.body.message).toMatch(/last working date/);
    const elig = await request(app).get('/api/v1/final-settlements/eligible').set(auth(t.hr));
    expect(elig.status).toBe(200);
    const names = elig.body.data.map((e) => e.name);
    expect(names).toEqual(expect.arrayContaining(['Luqman Leaver', 'Lubna Leaver']));
    expect(names).not.toContain('Ahmed Active');
    expect(elig.body.data.find((e) => e.name === 'Luqman Leaver')).toMatchObject({ suggestedExitType: 'resignation', clearance: { status: 'in_progress', pendingCategories: ['it'] } });
  });

  it('calculates every line on the server from live records', async () => {
    const res = await request(app).post('/api/v1/final-settlements').set(auth(t.hr)).send({ employeeId: String(t.leaver.emp._id), payableDays: 30, loanDeduction: 0 });
    expect(res.status).toBe(201);
    const s = res.body.data;
    t.id = s._id;
    expect(s.reference).toMatch(new RegExp(`^FS-${Y}-\\d{4}$`));
    expect(s.exitType).toBe('resignation');
    expect(line(s, 'unpaid_salary')).toBeUndefined(); // last month was paid
    expect(line(s, 'final_salary').amount).toBe(14 * 500000); // 14 days × gross/30
    expect(line(s, 'leave_encashment').amount).toBe(15 * 333333); // 15 days × basic/30
    expect(line(s, 'gratuity').amount).toBe(10000000 * s.calculation.serviceYears);
    expect(line(s, 'notice_recovery').amount).toBe(20 * 500000); // 20 of 30 days not served
    expect(line(s, 'loan')).toMatchObject({ amount: 3000000, ref: 'LN-77' });
    expect(line(s, 'expense_claim')).toMatchObject({ amount: 250000, ref: 'EXP-9' });
    expect(s.netSettlement).toBe(s.totalEarnings - s.totalDeductions);
    expect(s.clearance).toMatchObject({ status: 'in_progress', pendingCategories: ['it'] });

    expect((await request(app).post('/api/v1/final-settlements').set(auth(t.hr)).send({ employeeId: String(t.leaver.emp._id) })).status).toBe(409);
  });

  it('waiving notice needs a reason and removes the recovery; manual lines need a reason', async () => {
    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/recalculate`).set(auth(t.hr)).send({ waiveNotice: true })).status).toBe(400);
    const w = await request(app).post(`/api/v1/final-settlements/${t.id}/recalculate`).set(auth(t.hr)).send({ waiveNotice: true, waiverReason: 'Handover completed early' });
    expect(w.status).toBe(200);
    expect(line(w.body.data, 'notice_recovery')).toBeUndefined();

    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/adjustments`).set(auth(t.hr)).send({ kind: 'deduction', label: 'Tax', amount: 100 })).status).toBe(400);
    const adj = await request(app).post(`/api/v1/final-settlements/${t.id}/adjustments`).set(auth(t.hr)).send({ kind: 'deduction', label: 'Income tax on gratuity', amount: 1500000, reason: 'Tax advised by finance' });
    expect(adj.status).toBe(200);
    expect(adj.body.data.lines.filter((l) => l.source === 'manual')).toHaveLength(1);

    // recalculating keeps the manual line
    const re = await request(app).post(`/api/v1/final-settlements/${t.id}/recalculate`).set(auth(t.hr)).send({});
    expect(re.body.data.lines.filter((l) => l.source === 'manual')).toHaveLength(1);
    expect(re.body.data.history.map((h) => h.action)).toEqual(expect.arrayContaining(['created', 'recalculated', 'adjustment_added']));
  });

  it('approval needs payroll.approve, someone else, and clearance or an override; then it is frozen', async () => {
    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/submit`).set(auth(t.hr))).status).toBe(200);
    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/approve`).set(auth(t.hr))).status).toBe(403); // HR has no approve

    const blocked = await request(app).post(`/api/v1/final-settlements/${t.id}/approve`).set(auth(t.approver)).send({});
    expect(blocked.status).toBe(422);
    expect(blocked.body.message).toMatch(/clearance/);
    const ok = await request(app).post(`/api/v1/final-settlements/${t.id}/approve`).set(auth(t.approver)).send({ overrideReason: 'Laptop returned, IT to sign off later' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ status: 'approved', clearance: { overrideReason: 'Laptop returned, IT to sign off later' } });

    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/adjustments`).set(auth(t.hr)).send({ kind: 'earning', label: 'Bonus', amount: 100, reason: 'Late bonus' })).status).toBe(409);

    // the person who prepared a settlement cannot approve it
    const own = await request(app).post('/api/v1/final-settlements').set(auth(t.lead)).send({ employeeId: String(t.leaver2.emp._id), lastWorkingDate: LWD.toISOString().slice(0, 10) });
    expect(own.status).toBe(201);
    expect(own.body.data.exitType).toBe('termination');
    await request(app).post(`/api/v1/final-settlements/${own.body.data._id}/submit`).set(auth(t.lead));
    const self = await request(app).post(`/api/v1/final-settlements/${own.body.data._id}/approve`).set(auth(t.lead)).send({ overrideReason: 'not relevant here' });
    expect(self.status).toBe(403);
  });

  it('the employee sees their own approved settlement and statement, nobody else’s', async () => {
    expect((await request(app).get(`/api/v1/final-settlements/${t.id}`).set(auth(t.leaver))).status).toBe(200);
    expect((await request(app).get(`/api/v1/final-settlements/${t.id}`).set(auth(t.active))).status).toBe(404);
    expect((await request(app).get('/api/v1/final-settlements').set(auth(t.leaver))).status).toBe(403);
    const pdf = await request(app).get(`/api/v1/final-settlements/${t.id}/statement`).set(auth(t.leaver));
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const mine = await request(app).get('/api/v1/final-settlements/mine').set(auth(t.leaver));
    expect(mine.body.data).toHaveLength(1);
  });

  it('paying needs a reference, settles loans, claims and leave days, and happens once', async () => {
    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/pay`).set(auth(t.approver)).send({ method: 'bank_transfer' })).status).toBe(400);
    const paid = await request(app).post(`/api/v1/final-settlements/${t.id}/pay`).set(auth(t.approver)).send({ method: 'bank_transfer', reference: 'IBFT-FS-1' });
    expect(paid.status).toBe(200);
    expect(paid.body.data.status).toBe('paid');

    const loan = await Loan.findOne({ loanId: 'LN-77' }).lean();
    expect(loan).toMatchObject({ remainingBalance: 0, status: 'closed' });
    expect(loan.repayments.at(-1)).toMatchObject({ amount: 3000000, reference: paid.body.data.reference });
    expect((await Expense.findOne({ claimNumber: 'EXP-9' }).lean()).status).toBe('reimbursed');
    const bal = await LeaveBalance.findOne({ employeeId: t.leaver.emp._id, year: Y }).lean();
    expect(bal.balances[0].encashedDays).toBe(15);

    expect((await request(app).post(`/api/v1/final-settlements/${t.id}/pay`).set(auth(t.approver)).send({ method: 'cash' })).status).toBe(409);

    const list = await request(app).get('/api/v1/final-settlements?status=paid&search=Luqman').set(auth(t.hr));
    expect(list.body.data.docs).toHaveLength(1);
    expect(list.body.data.summary.paidThisYear.count).toBe(1);
  });

  it('the old endpoint that changed employee status from a calculator is gone', async () => {
    expect((await request(app).post(`/api/v1/payroll/final-settlement/${t.active.emp._id}`).set(auth(t.hr)).send({})).status).toBe(404);
    expect((await Employee.findById(t.active.emp._id).lean()).status).toBe('Active');
  });
});
