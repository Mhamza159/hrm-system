/**
 * Payroll reports: only released slips count (no drafts, no archived runs), employer EOBI is the
 * stored share, every month in the range is listed, variance uses the previous period, the
 * register buckets pay types and totals the whole month, and employees cannot read any of it.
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
import { Payslip } from '../src/models/payslip.model.js';
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Payroll reports', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_payroll_reports'));
    await mongoose.connection.dropDatabase();
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    t.eng = eng;

    const mk = async (n, name, role, departmentId) => {
      const user = await User.create({ email: `rp${n}@rep.test`, passwordHash: 'x', roles: [await roleId(role)] });
      const emp = await Employee.create({ employeeCode: `RP-${n}`, name, email: `rp${n}@rep.test`, phone: '03001234567', joiningDate: new Date('2024-01-01'), status: 'Active', userId: user._id, departmentId });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp, token: sign(user) };
    };
    t.hr = await mk(1, 'Hina HR', 'HR Manager', ops._id);
    t.a = await mk(2, 'Ali Engineer', 'Employee', eng._id);
    t.b = await mk(3, 'Bina Ops', 'Employee', ops._id);

    const run = async (month, status, extra = {}) =>
      PayrollRun.create({ month, year: 2030, status, generatedBy: t.hr.user._id, cycleStartDate: new Date(2030, month - 1, 1), cycleEndDate: new Date(2030, month, 0), payDate: new Date(2030, month, 1), ...extra });
    const r1 = await run(1, 'paid', { paidAt: new Date('2030-02-01'), paymentMethod: 'bank_transfer', disbursementReference: 'IBFT-1' });
    const r2 = await run(2, 'approved');
    const r3 = await run(3, 'review');
    const dead = await run(4, 'paid', { isDeleted: true });

    const slip = (r, who, status, gross, extra = {}) => ({
      payrollRunId: r._id, employeeId: who.emp._id, month: r.month, year: 2030, status,
      earnings: [
        { name: 'Basic', category: 'basic', amount: gross - 2000000 },
        { name: 'House rent', category: 'house_rent', amount: 1500000 },
        { name: 'Overtime', category: 'overtime', amount: 500000 }
      ],
      deductions: [
        { name: 'Income tax', category: 'tax', amount: 400000 },
        { name: 'EOBI', category: 'eobi', amount: 37000 },
        { name: 'Loan', category: 'loan_installment', amount: 100000 }
      ],
      grossPay: gross, totalDeductions: 537000, netPay: gross - 537000, taxWithheld: 400000,
      eobiEmployee: 37000, eobiEmployer: 185000, providentFundEmployer: 50000, overtimeHours: 4, overtimePay: 500000,
      ...extra
    });
    await Payslip.create([
      slip(r1, t.a, 'paid', 10000000),
      slip(r1, t.b, 'paid', 8000000),
      slip(r2, t.a, 'approved', 10000000),
      slip(r2, t.b, 'approved', 8000000),
      slip(r3, t.a, 'draft', 99900000), // not released
      { ...slip(dead, t.a, 'paid', 77700000), isDeleted: true } // archived run
    ]);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
  const auth = (who) => ({ Authorization: `Bearer ${who.token}` });

  it('summary counts released slips only, lists every month with its run, and compares with the previous period', async () => {
    const res = await request(app).get('/api/v1/reports/payroll/summary?from=2030-01&to=2030-04').set(auth(t.hr));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.totals).toMatchObject({ gross: 36000000, net: 36000000 - 4 * 537000, slips: 4, employees: 2, tax: 1600000 });
    expect(d.totals.employerContributions).toBe(4 * (185000 + 50000));
    expect(d.totals.employerCost).toBe(36000000 + 4 * 235000);
    expect(d.monthly.map((m) => m.month)).toEqual([1, 2, 3, 4]);
    expect(d.monthly[0].run).toMatchObject({ status: 'paid', paymentMethod: 'bank_transfer', reference: 'IBFT-1' });
    expect(d.monthly[2]).toMatchObject({ gross: 0, run: { status: 'review' } }); // draft pay is not reported
    expect(d.monthly[3]).toMatchObject({ gross: 0, run: null }); // archived run is gone
    expect(d.previousPeriod).toEqual({ from: { year: 2029, month: 9 }, to: { year: 2029, month: 12 } });
    expect(d.previous.gross).toBe(0);
    expect(d.earnings.find((e) => e.category === 'basic').amount).toBe(36000000 - 4 * 2000000);
    expect(d.deductions.find((e) => e.category === 'loan_installment').amount).toBe(400000);
    expect(d.departments.map((x) => x.name)).toEqual(['Engineering', 'Operations']);
    expect(d.overtime[0]).toMatchObject({ name: 'Ali Engineer', hours: 8, months: 2 });
  });

  it('department filter narrows every figure', async () => {
    const res = await request(app).get(`/api/v1/reports/payroll/summary?from=2030-01&to=2030-02&departmentId=${t.eng._id}`).set(auth(t.hr));
    expect(res.body.data.totals).toMatchObject({ gross: 20000000, employees: 1 });
  });

  it('register buckets pay types per employee and totals the whole month, independent of the page', async () => {
    const res = await request(app).get('/api/v1/reports/payroll/register?year=2030&month=1&limit=1').set(auth(t.hr));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.rows).toHaveLength(1);
    expect(d.meta.totalDocs).toBe(2);
    expect(d.rows[0]).toMatchObject({ code: 'RP-2', basic: 8000000, allowances: 1500000, overtime: 500000, tax: 400000, loans: 100000, net: 10000000 - 537000, employerContributions: 235000 });
    expect(d.totals).toMatchObject({ gross: 18000000, tax: 800000, net: 18000000 - 2 * 537000 });
    expect(d.run).toMatchObject({ status: 'paid' });
    // the draft month has nothing released
    expect((await request(app).get('/api/v1/reports/payroll/register?year=2030&month=3').set(auth(t.hr))).body.data.rows).toHaveLength(0);
  });

  it('statutory report uses the stored employer EOBI and lists tax per employee', async () => {
    const res = await request(app).get('/api/v1/reports/payroll/statutory?from=2030-01&to=2030-02').set(auth(t.hr));
    const d = res.body.data;
    expect(d.totals).toMatchObject({ tax: 1600000, eobiEmployee: 148000, eobiEmployer: 740000, pfEmployer: 200000, taxpayers: 4 });
    expect(d.employees).toHaveLength(2);
    expect(d.employees[0]).toMatchObject({ tax: 800000, months: 2 });

    const legacy = await request(app).get('/api/v1/reports/eobi-compliance?year=2030').set(auth(t.hr));
    expect(legacy.body.data.totalEmployerEobiPaisa).toBe(740000); // stored share, not employee × 5
  });

  it('rejects bad periods and closes reports to employees', async () => {
    expect((await request(app).get('/api/v1/reports/payroll/summary?from=2030-05&to=2030-01').set(auth(t.hr))).status).toBe(400);
    expect((await request(app).get('/api/v1/reports/payroll/summary?from=2030-13').set(auth(t.hr))).status).toBe(400);
    expect((await request(app).get('/api/v1/reports/payroll/summary').set(auth(t.a))).status).toBe(403);
    expect((await request(app).get('/api/v1/reports/payroll/register?year=2030&month=1').set(auth(t.a))).status).toBe(403);
  });
});
