/**
 * Salary slip document: who can read it, what it shows (masked identifiers, YTD, company),
 * the sample template, and disbursement details recorded when a run is marked paid.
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
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { Payslip } from '../src/models/payslip.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { encrypt } from '../src/utils/crypto.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Payroll — salary slip view, template and disbursement', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_payslip_view'));
    await mongoose.connection.dropDatabase();
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const viewer = await Role.create({ name: 'Payroll Viewer', permissions: [{ action: 'payroll.view', subject: 'Payroll', scope: 'all' }] });

    let n = 0;
    const person = async (name, role, extra = {}) => {
      n += 1;
      const user = await User.create({ email: `pv${n}@slip.test`, passwordHash: 'x', roles: [role] });
      const emp = await Employee.create({
        employeeCode: `PV-${n}`, name, email: `pv${n}@slip.test`, phone: '03001234567', joiningDate: new Date('2024-03-01'), status: 'Active', userId: user._id, ...extra
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp, token: sign(user) };
    };
    t.sa = await person('Super Admin', await roleId('Super Admin'));
    t.viewer = await person('Payroll Viewer', viewer._id);
    t.emp = await person('Sara Ahmed', await roleId('Employee'), {
      cnic: encrypt('3520212345671'),
      bankDetails: { bankName: 'Meezan Bank', iban: encrypt('PK36MEZN0000001234567890') }
    });

    const runBase = { year: 2026, generatedBy: t.sa.user._id, totalEmployees: 1 };
    t.paidRun = await PayrollRun.create({
      ...runBase, month: 1, status: 'approved', cycleStartDate: new Date('2026-01-01'), cycleEndDate: new Date('2026-01-31'), payDate: new Date('2026-02-01')
    });
    t.draftRun = await PayrollRun.create({
      ...runBase, month: 2, status: 'draft', cycleStartDate: new Date('2026-02-01'), cycleEndDate: new Date('2026-02-28'), payDate: new Date('2026-03-01')
    });
    const slip = (run, status, netPay) => ({
      payrollRunId: run._id, employeeId: t.emp.emp._id, month: run.month, year: 2026, status,
      earnings: [{ name: 'Basic Salary', category: 'basic', amount: 10000000 }],
      deductions: [{ name: 'Income Tax', category: 'tax', amount: 500000 }],
      grossPay: 10000000, totalDeductions: 10000000 - netPay, netPay, taxWithheld: 500000, eobiEmployer: 185000
    });
    t.janSlip = await Payslip.create(slip(t.paidRun, 'approved', 9500000));
    t.febSlip = await Payslip.create(slip(t.draftRun, 'draft', 0));
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const auth = (who) => ({ Authorization: `Bearer ${who.token}` });

  it('an employee reads their released slip with masked CNIC/account, company block and YTD', async () => {
    const res = await request(app).get(`/api/v1/payslips/${t.janSlip._id}`).set(auth(t.emp));
    expect(res.status).toBe(200);
    const v = res.body.data;
    expect(v.reference).toBe('PS-202601-PV-3');
    expect(v.employee).toMatchObject({ name: 'Sara Ahmed', cnic: '35202-*******-1' });
    expect(v.payment).toMatchObject({ method: 'bank_transfer', bankName: 'Meezan Bank', account: '•••• 7890' });
    expect(v.ytd).toMatchObject({ gross: 10000000, net: 9500000, months: 1 });
    expect(v.employerContributions.eobi).toBe(185000);
    expect(v.company).toHaveProperty('name');
    expect(JSON.stringify(v)).not.toContain('3520212345671');
  });

  it('an employee cannot see their own draft slip; payroll viewers can', async () => {
    expect((await request(app).get(`/api/v1/payslips/${t.febSlip._id}`).set(auth(t.emp))).status).toBe(404);
    expect((await request(app).get(`/api/v1/payslips/${t.febSlip._id}/pdf`).set(auth(t.emp))).status).toBe(404);
    expect((await request(app).get(`/api/v1/payslips/${t.febSlip._id}`).set(auth(t.viewer))).status).toBe(200);
  });

  it('run detail lists masked identifiers and review checks', async () => {
    const res = await request(app).get(`/api/v1/payroll/runs/${t.draftRun._id}`).set(auth(t.sa));
    expect(res.status).toBe(200);
    expect(res.body.data.payslips[0].employeeId.cnic).toBe('35202-*******-1');
    expect(res.body.data.payslips[0].employeeId.bankDetails).toEqual({ bankName: 'Meezan Bank', account: '•••• 7890' });
    expect(res.body.data.checks).toMatchObject({ zeroOrNegativeNet: 1, withoutBankAccount: 0 });
    expect(res.body.data.checks.previous).toMatchObject({ month: 1, year: 2026 });
  });

  it('the sample template needs payroll.manage and is marked as a sample', async () => {
    expect((await request(app).get('/api/v1/payroll/payslip-template').set(auth(t.emp))).status).toBe(403);
    const res = await request(app).get('/api/v1/payroll/payslip-template').set(auth(t.sa));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ isSample: true, employee: { cnic: '35202-*******-1' } });
    expect(res.body.data.netPay).toBe(res.body.data.grossPay - res.body.data.totalDeductions);
  });

  it('marking paid records method, date and reference, and rejects a future date', async () => {
    const url = `/api/v1/payroll/runs/${t.paidRun._id}/mark-paid`;
    expect((await request(app).patch(url).set(auth(t.sa)).send({ paymentMethod: 'wire' })).status).toBe(400);
    expect((await request(app).patch(url).set(auth(t.sa)).send({ paymentMethod: 'bank_transfer', paidAt: '2099-01-01' })).status).toBe(400);

    const res = await request(app)
      .patch(url)
      .set(auth(t.sa))
      .send({ paymentMethod: 'bank_transfer', paidAt: '2026-02-01', disbursementReference: ' IBFT-778812 ' });
    expect(res.status).toBe(200);
    const run = await PayrollRun.findById(t.paidRun._id).lean();
    expect(run).toMatchObject({ status: 'paid', paymentMethod: 'bank_transfer', disbursementReference: 'IBFT-778812' });
    expect(new Date(run.paidAt).toISOString().slice(0, 10)).toBe('2026-02-01');

    const slip = await request(app).get(`/api/v1/payslips/${t.janSlip._id}`).set(auth(t.emp));
    expect(slip.body.data.payment).toMatchObject({ method: 'bank_transfer', reference: 'IBFT-778812' });
    expect(slip.body.data.status).toBe('paid');
  });
});
