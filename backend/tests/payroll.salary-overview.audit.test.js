/**
 * Payroll audit: salary structure access (PBAC, no self-pay), revision rules, coverage summary,
 * and the payroll runs overview summary computed across all runs (not just the current page).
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
import { PayrollRun } from '../src/models/payrollRun.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Payroll — salary structures & overview audit', () => {
  const t = {};

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_payroll_salary_audit'));
    await mongoose.connection.dropDatabase();
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const payrollOfficer = await Role.create({ name: 'Payroll Officer', permissions: [{ action: 'payroll.manage', subject: 'Payroll', scope: 'all' }] });
    const narrowHr = await Role.create({ name: 'Narrow Payroll', permissions: [{ action: 'payroll.view', subject: 'Payroll', scope: 'own' }] });

    let n = 0;
    const person = async (name, roleIdValue, salaryPkr) => {
      n += 1;
      const user = await User.create({ email: `pa${n}@audit.test`, passwordHash: 'x', roles: [roleIdValue] });
      const emp = await Employee.create({
        employeeCode: `PA-${n}`, name, email: `pa${n}@audit.test`, phone: '03001234567', joiningDate: new Date('2025-01-01'), status: 'Active', userId: user._id
      });
      user.employeeId = emp._id;
      await user.save();
      if (salaryPkr) {
        await SalaryStructure.create({
          employeeId: emp._id, effectiveFrom: new Date('2025-01-01'), basicSalary: salaryPkr * 100, grossSalary: salaryPkr * 100,
          providentFundEnabled: true, providentFundRate: 5, status: 'active'
        });
      }
      return { user, emp, token: sign(user) };
    };

    t.sa = await person('Super Admin Person', await roleId('Super Admin'), 300000);
    t.hr = await person('HR Person', await roleId('HR Manager'), 150000);
    t.officer = await person('Payroll Officer', payrollOfficer._id, 100000);
    t.narrow = await person('Narrow HR', narrowHr._id, 90000);
    t.emp = await person('Plain Employee', await roleId('Employee'), 60000);
    t.noSalary = await person('New Joiner', await roleId('Employee'), null);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const auth = (who) => ({ Authorization: `Bearer ${who.token}` });

  it('detail view follows permission: a custom payroll.manage:all role can open anyone, payroll.view:own only themselves', async () => {
    expect((await request(app).get(`/api/v1/salary-structures/employee/${t.emp.emp._id}`).set(auth(t.officer))).status).toBe(200);
    expect((await request(app).get(`/api/v1/salary-structures/employee/${t.emp.emp._id}`).set(auth(t.narrow))).status).toBe(403);
    expect((await request(app).get(`/api/v1/salary-structures/employee/${t.narrow.emp._id}`).set(auth(t.narrow))).status).toBe(200);
    expect((await request(app).get(`/api/v1/salary-structures/employee/${t.hr.emp._id}`).set(auth(t.emp))).status).toBe(403);
  });

  it('nobody but Super Admin can assign or raise their own salary', async () => {
    const raiseOwn = await request(app)
      .put(`/api/v1/salary-structures/employee/${t.hr.emp._id}`)
      .set(auth(t.hr))
      .send({ effectiveFrom: '2026-06-01', basicSalary: 99900000, revisionReason: 'Self raise' });
    expect(raiseOwn.status).toBe(403);

    const assignOwn = await request(app)
      .post('/api/v1/salary-structures')
      .set(auth(t.officer))
      .send({ employeeId: String(t.officer.emp._id), effectiveFrom: '2026-01-01', basicSalary: 100 });
    expect(assignOwn.status).toBe(403);

    const saOwn = await request(app)
      .put(`/api/v1/salary-structures/employee/${t.sa.emp._id}`)
      .set(auth(t.sa))
      .send({ effectiveFrom: '2026-06-01', basicSalary: 31000000, revisionReason: 'Board approved' });
    expect(saOwn.status).toBe(200);
  });

  it('a revision must start after the current one, and omitted PF/EOBI flags are inherited, not reset', async () => {
    const early = await request(app)
      .put(`/api/v1/salary-structures/employee/${t.emp.emp._id}`)
      .set(auth(t.hr))
      .send({ effectiveFrom: '2024-12-01', basicSalary: 7000000, revisionReason: 'Backdated' });
    expect(early.status).toBe(400);

    const ok = await request(app)
      .put(`/api/v1/salary-structures/employee/${t.emp.emp._id}`)
      .set(auth(t.hr))
      .send({ effectiveFrom: '2026-07-01', basicSalary: 7000000, revisionReason: 'Annual increment' });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ providentFundEnabled: true, providentFundRate: 5, basicSalary: 7000000 });

    const all = await SalaryStructure.find({ employeeId: t.emp.emp._id }).lean();
    expect(all.filter((s) => s.status === 'active')).toHaveLength(1);
    expect(all.filter((s) => s.status === 'superseded')).toHaveLength(1);
  });

  it('a zero basic salary is rejected', async () => {
    const res = await request(app)
      .post('/api/v1/salary-structures')
      .set(auth(t.hr))
      .send({ employeeId: String(t.noSalary.emp._id), effectiveFrom: '2026-01-01', basicSalary: 0 });
    expect(res.status).toBe(400);
  });

  it('search with regex characters does not crash', async () => {
    const res = await request(app).get('/api/v1/salary-structures?search=' + encodeURIComponent('(HR')).set(auth(t.hr));
    expect(res.status).toBe(200);
  });

  it('coverage summary lists employees with no salary (payroll would skip them); employees cannot read it', async () => {
    const res = await request(app).get('/api/v1/salary-structures/summary').set(auth(t.hr));
    expect(res.status).toBe(200);
    expect(res.body.data.unassigned.map((e) => e.name)).toContain('New Joiner');
    expect(res.body.data.unassignedCount).toBe(res.body.data.unassigned.length);
    expect(res.body.data.activeStructures).toBeGreaterThanOrEqual(5);
    expect((await request(app).get('/api/v1/salary-structures/summary').set(auth(t.emp))).status).toBe(403);
  });

  it('payroll pays the salary in effect for the cycle: a raise dated after the cycle is not paid early', async () => {
    const { salaryInEffectFilter, latestPerEmployee } = await import('../src/modules/payroll/payrollCycle.js');
    const empId = t.hr.emp._id;
    // Current: 150,000 since 2025-01-01. Raise to 200,000 effective 2027-01-01, entered now.
    const raise = await request(app)
      .put(`/api/v1/salary-structures/employee/${empId}`)
      .set(auth(t.sa))
      .send({ effectiveFrom: '2027-01-01', basicSalary: 20000000, revisionReason: 'January raise' });
    expect(raise.status).toBe(200);

    const pick = async (cycleEnd) =>
      latestPerEmployee(await SalaryStructure.find(await salaryInEffectFilter(new Date(cycleEnd), empId)).lean())[0];

    // December 2026 cycle still pays the old (now superseded) salary
    expect((await pick('2026-12-31')).basicSalary).toBe(15000000);
    // January 2027 cycle pays the raise
    expect((await pick('2027-01-31')).basicSalary).toBe(20000000);
    // Someone whose first salary starts after the cycle is not in it at all
    expect(await pick('2024-12-31')).toBeUndefined();

    // Other money code uses today's salary too: encashment rate is still 150,000 / 30, not the raise
    const { getEncashmentContext } = await import('../src/modules/leaves/leave.service.js');
    expect((await getEncashmentContext(empId, 2026)).dailyRatePaisa).toBe(Math.round(15000000 / 30));

    // History shows today's salary as current and the raise as upcoming
    const hist = await request(app).get(`/api/v1/salary-structures/employee/${empId}`).set(auth(t.sa));
    expect(hist.body.data.current.basicSalary).toBe(15000000);
    expect(hist.body.data.upcoming.basicSalary).toBe(20000000);
  });

  it('an archived run cannot be restored once a newer run replaced it; archive count follows the year', async () => {
    const base = (createdAt) => ({
      month: 5, year: 2032, status: 'draft', isDeleted: true, createdAt, generatedBy: t.hr.user._id,
      cycleStartDate: new Date('2032-05-01'), cycleEndDate: new Date('2032-05-31'), payDate: new Date('2032-06-01')
    });
    const { insertedIds } = await PayrollRun.collection.insertMany([base(new Date('2032-05-31')), base(new Date('2032-06-02'))]);
    const [olderId, newerId] = [insertedIds[0], insertedIds[1]];

    expect((await request(app).post(`/api/v1/payroll/runs/${olderId}/restore`).set(auth(t.sa))).status).toBe(409);
    expect((await request(app).post(`/api/v1/payroll/runs/${newerId}/restore`).set(auth(t.sa))).status).toBe(200);

    await PayrollRun.updateOne({ _id: newerId }, { isDeleted: true });
    expect((await request(app).get('/api/v1/payroll/runs?year=2032&archived=true').set(auth(t.sa))).body.archivedCount).toBe(2);
    expect((await request(app).get('/api/v1/payroll/runs?year=2030&archived=true').set(auth(t.sa))).body.archivedCount).toBe(0);
  });

  it('runs overview summary covers every run of the year, not just the current page', async () => {
    await PayrollRun.collection.insertMany(
      [1, 2, 3].map((m) => ({
        month: m, year: 2031, status: 'paid', totalGrossPay: 1000000, totalNetPay: 900000, totalTaxWithheld: 50000, totalEmployees: 1,
        isDeleted: false, createdAt: new Date()
      })).concat([{ month: 4, year: 2031, status: 'draft', totalGrossPay: 1000000, totalNetPay: 800000, totalTaxWithheld: 0, isDeleted: false, createdAt: new Date() }])
    );
    const res = await request(app).get('/api/v1/payroll/runs?year=2031&limit=1').set(auth(t.sa));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.summary).toMatchObject({
      runs: { paid: 3, draft: 1, review: 0, approved: 0 },
      paidNetPaisa: 2700000,
      paidTaxPaisa: 150000,
      pendingNetPaisa: 800000
    });
    expect(res.body.summary.latest).toMatchObject({ month: 4, year: 2031 });
  });
});
