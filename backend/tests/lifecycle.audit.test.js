/**
 * @file lifecycle.audit.test.js
 * @description Regression tests for the lifecycle audit: scope, resignation withdraw and single decision,
 * offboarding due dates, clearance guards, termination hook, settlement read-out, overview and tasks.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Department } from '../src/models/department.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Asset } from '../src/models/asset.model.js';
import ChecklistTemplate from '../src/models/checklistTemplate.model.js';
import Checklist from '../src/models/checklist.model.js';
import Resignation from '../src/models/resignation.model.js';
import ExitInterview from '../src/models/exitInterview.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { updateEmployeeStatus } from '../src/modules/employees/employee.service.js';
import { initOnboardingForEmployee } from '../src/modules/onboarding/onboarding.service.js';

const DAY = 86400000;
const ymd = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
const token = (user, roleName) => jwt.sign({ userId: String(user._id), email: user.email, roles: [roleName] }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
const clear = () => Promise.all([User, Role, Department, Employee, Asset, ChecklistTemplate, Checklist, Resignation, ExitInterview].map((m) => m.deleteMany({})));

describe('Lifecycle audit', () => {
  const t = {};
  const e = {};
  let eng;
  let sales;
  let bobResignationId;
  let bobOffboardingId;

  const person = async (name, code, roleName, extra = {}) => {
    const role = await Role.findOne({ name: roleName });
    const user = await User.create({ name, email: `${code.toLowerCase()}@lifecycle.test`, passwordHash: 'x', roles: [role._id], status: 'active', isActive: true });
    const emp = await Employee.create({ userId: user._id, name, employeeCode: code, email: user.email, joiningDate: new Date('2024-01-01'), status: 'Active', ...extra });
    return { user, emp, token: token(user, roleName) };
  };

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_lifecycle_audit'));
    await clear();
    await seedRolesAndAdmin();

    eng = await Department.create({ name: 'Engineering', code: 'ENG', isActive: true });
    sales = await Department.create({ name: 'Sales', code: 'SAL', isActive: true });

    const hr = await person('Hina HR', 'LC-HR', 'HR Manager');
    const dm = await person('Danish Manager', 'LC-DM', 'Department Manager', { departmentId: eng._id });
    eng.headId = dm.user._id;
    await eng.save();
    const bob = await person('Bob Dev', 'LC-BOB', 'Employee', { departmentId: eng._id, managerId: dm.emp._id });
    const carol = await person('Carol Sales', 'LC-CAR', 'Employee', { departmentId: sales._id, managerId: dm.emp._id });
    const dave = await person('Dave Sales', 'LC-DAV', 'Employee', { departmentId: sales._id });
    Object.assign(t, { hr: hr.token, dm: dm.token, bob: bob.token, carol: carol.token, dave: dave.token });
    Object.assign(e, { hr, dm, bob, carol, dave });

    await ChecklistTemplate.create({
      name: 'Standard exit',
      type: 'offboarding',
      departmentId: null,
      createdBy: hr.user._id,
      tasks: [
        { title: 'Return laptop', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
        { title: 'Handover', category: 'department', roleAssignee: 'manager', dueDaysOffset: -5 },
        { title: 'Final HR check', category: 'hr', roleAssignee: 'hr', dueDaysOffset: 0 }
      ]
    });
  });

  afterAll(async () => {
    await clear();
    await mongoose.disconnect();
  });

  it('rejects a resignation dated in the past', async () => {
    const res = await request(app).post('/api/v1/resignations').set('Authorization', `Bearer ${t.bob}`)
      .send({ intendedLastWorkingDay: ymd(-3), reason: 'relocation' });
    expect(res.status).toBe(400);
  });

  it('lets only the owner withdraw, and only while under review', async () => {
    const sub = await request(app).post('/api/v1/resignations').set('Authorization', `Bearer ${t.bob}`)
      .send({ intendedLastWorkingDay: ymd(30), reason: 'relocation' });
    expect(sub.status).toBe(201);
    const id = sub.body.data._id;

    expect((await request(app).patch(`/api/v1/resignations/${id}/withdraw`).set('Authorization', `Bearer ${t.carol}`)).status).toBe(403);
    const w = await request(app).patch(`/api/v1/resignations/${id}/withdraw`).set('Authorization', `Bearer ${t.bob}`);
    expect(w.status).toBe(200);
    expect(w.body.data.status).toBe('withdrawn');
    expect((await request(app).patch(`/api/v1/resignations/${id}/withdraw`).set('Authorization', `Bearer ${t.bob}`)).status).toBe(400);
  });

  it('scopes the resignation queue: the manager sees their department and direct reports only', async () => {
    const bob = await request(app).post('/api/v1/resignations').set('Authorization', `Bearer ${t.bob}`).send({ intendedLastWorkingDay: ymd(30), reason: 'better_opportunity' });
    bobResignationId = bob.body.data._id;
    await request(app).post('/api/v1/resignations').set('Authorization', `Bearer ${t.carol}`).send({ intendedLastWorkingDay: ymd(40), reason: 'higher_education' });
    await request(app).post('/api/v1/resignations').set('Authorization', `Bearer ${t.dave}`).send({ intendedLastWorkingDay: ymd(40), reason: 'relocation' });

    const dm = await request(app).get('/api/v1/resignations?status=submitted').set('Authorization', `Bearer ${t.dm}`);
    expect(dm.status).toBe(200);
    expect(dm.body.data.map((r) => r.employeeId.name).sort()).toEqual(['Bob Dev', 'Carol Sales']);

    const hr = await request(app).get('/api/v1/resignations?status=submitted').set('Authorization', `Bearer ${t.hr}`);
    expect(hr.body.data).toHaveLength(3);
    const row = hr.body.data.find((r) => r._id === bobResignationId);
    expect(row.employeeId.departmentId.name).toBe('Engineering');
    expect(row.exitInterviewSubmitted).toBe(false);
  });

  it('blocks the exit interview until the resignation is accepted', async () => {
    const carolRes = await Resignation.findOne({ employeeId: e.carol.emp._id, status: 'submitted' });
    const res = await request(app).post('/api/v1/exit-interviews').set('Authorization', `Bearer ${t.carol}`).send({
      resignationId: String(carolRes._id),
      ratings: { cultureRating: 4, managementRating: 4, compensationRating: 3, workLifeBalanceRating: 4, careerGrowthRating: 3 },
      primaryReason: 'Studies abroad'
    });
    expect(res.status).toBe(400);
  });

  it('decides once, checks dates and handover, and anchors due dates on the last working day', async () => {
    const early = await request(app).patch(`/api/v1/resignations/${bobResignationId}/decide`).set('Authorization', `Bearer ${t.dm}`)
      .send({ status: 'accepted', officialLastWorkingDay: ymd(-10) });
    expect(early.status).toBe(400);

    const ok = await request(app).patch(`/api/v1/resignations/${bobResignationId}/decide`).set('Authorization', `Bearer ${t.dm}`)
      .send({ status: 'accepted', officialLastWorkingDay: ymd(20), handoverEmployeeId: String(e.carol.emp._id), noticePeriodDays: 20, comments: 'Thanks Bob' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.decisionComments).toBe('Thanks Bob');
    expect(ok.body.data.noticePeriodDays).toBe(20);
    expect((await Employee.findById(e.bob.emp._id)).status).toBe('Notice');

    const again = await request(app).patch(`/api/v1/resignations/${bobResignationId}/decide`).set('Authorization', `Bearer ${t.hr}`)
      .send({ status: 'rejected', rejectionReason: 'Changed mind' });
    expect(again.status).toBe(400);

    const chk = await Checklist.findOne({ employeeId: e.bob.emp._id, type: 'offboarding' });
    bobOffboardingId = String(chk._id);
    expect(String(chk.resignationId)).toBe(bobResignationId);
    const lwd = new Date(ymd(20)).getTime();
    const handover = chk.tasks.find((x) => x.category === 'department');
    expect(Math.round((lwd - handover.dueDate.getTime()) / DAY)).toBe(5);
    expect(String(handover.ownerId)).toBe(String(e.dm.user._id));
  });

  it('guards clearance sign-off by category, repeat and scope', async () => {
    const url = `/api/v1/offboarding/${bobOffboardingId}/clear`;
    expect((await request(app).post(url).set('Authorization', `Bearer ${t.dm}`).send({ departmentCategory: 'it' })).status).toBe(403);
    expect((await request(app).post(url).set('Authorization', `Bearer ${t.dm}`).send({ departmentCategory: 'department', notes: 'Docs handed over' })).status).toBe(200);
    expect((await request(app).post(url).set('Authorization', `Bearer ${t.dm}`).send({ departmentCategory: 'department' })).status).toBe(400);
    const admin = await request(app).post(url).set('Authorization', `Bearer ${t.hr}`).send({ departmentCategory: 'admin' });
    expect(admin.status).toBe(400);
    expect((await Checklist.findById(bobOffboardingId)).tasks).toHaveLength(3);

    const remind = await request(app).post(`/api/v1/offboarding/${bobOffboardingId}/remind`).set('Authorization', `Bearer ${t.hr}`);
    expect(remind.status).toBe(200);
    expect(remind.body.data.reminded).toBeGreaterThanOrEqual(1);
  });

  it('shows assets in the settlement read-out and blocks IT clearance while they are out', async () => {
    const asset = await Asset.create({ assetTag: 'LC-AST-1', name: 'ThinkPad', type: 'laptop', serialNumber: 'LC-SN-1', status: 'assigned', assignedTo: e.bob.emp._id });
    const sum = await request(app).get(`/api/v1/offboarding/${bobOffboardingId}/settlement-summary`).set('Authorization', `Bearer ${t.hr}`);
    expect(sum.status).toBe(200);
    expect(sum.body.data.assets.map((a) => a.assetTag)).toEqual(['LC-AST-1']);
    expect(sum.body.data.outstandingLoansPaisa).toBe(0);
    expect(sum.body.data.settlement).toBeNull();
    expect(sum.body.data.canStartSettlement).toBe(true);
    expect(sum.body.data.lastWorkingDay.slice(0, 10)).toBe(ymd(20));

    expect((await request(app).post(`/api/v1/offboarding/${bobOffboardingId}/clear`).set('Authorization', `Bearer ${t.hr}`).send({ departmentCategory: 'it' })).status).toBe(400);
    await Asset.deleteOne({ _id: asset._id });

    const detail = await request(app).get(`/api/v1/offboarding/${bobOffboardingId}`).set('Authorization', `Bearer ${t.dm}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.assets).toHaveLength(0);
    expect(detail.body.data.employeeId.name).toBe('Bob Dev');
  });

  it('lets an employee download only their own letters, after clearance', async () => {
    expect((await request(app).get(`/api/v1/employees/${e.bob.emp._id}/letters/experience`).set('Authorization', `Bearer ${t.bob}`)).status).toBe(400);
    expect((await request(app).get(`/api/v1/employees/${e.bob.emp._id}/letters/experience`).set('Authorization', `Bearer ${t.carol}`)).status).toBe(403);
  });

  it('opens an exit clearance when an employee is terminated', async () => {
    await updateEmployeeStatus(String(e.dave.emp._id), { status: 'Terminated', reason: 'Policy breach' }, { _id: e.hr.user._id });
    const chk = await Checklist.findOne({ employeeId: e.dave.emp._id, type: 'offboarding' });
    expect(chk).toBeTruthy();
    expect(chk.exitType).toBe('termination');
  });

  it('builds a scoped overview', async () => {
    const hr = await request(app).get('/api/v1/onboarding/overview').set('Authorization', `Bearer ${t.hr}`);
    expect(hr.status).toBe(200);
    expect(hr.body.data.counts.pendingResignations).toBe(2);
    expect(hr.body.data.counts.activeClearances).toBe(2);
    expect(hr.body.data.counts.inNotice).toBe(1);
    expect(hr.body.data.trend).toHaveLength(6);
    expect(hr.body.data.reasons.find((r) => r.reason === 'better_opportunity').count).toBe(1);
    expect(hr.body.data.exitInterviews.count).toBe(0);
    expect(hr.body.data.upcomingExits.map((x) => x.employee.name)).toContain('Bob Dev');

    const dm = await request(app).get('/api/v1/onboarding/overview').set('Authorization', `Bearer ${t.dm}`);
    expect(dm.body.data.counts.activeClearances).toBe(1);
    expect(dm.body.data.exitInterviews).toBeNull();
  });

  it('completes, reopens and cancels onboarding tasks with guards', async () => {
    const emp = await Employee.findById(e.carol.emp._id).lean();
    const chk = await initOnboardingForEmployee({ employee: emp });
    const own = chk.tasks.find((x) => x.roleAssignee === 'employee');

    const mine = await request(app).get('/api/v1/onboarding/tasks/my').set('Authorization', `Bearer ${t.carol}`);
    expect(mine.body.data.find((x) => x._id === String(own._id)).checklistType).toBe('onboarding');

    expect((await request(app).patch(`/api/v1/onboarding/tasks/${own._id}/complete`).set('Authorization', `Bearer ${t.carol}`).send({})).status).toBe(200);
    expect((await request(app).patch(`/api/v1/onboarding/tasks/${own._id}/complete`).set('Authorization', `Bearer ${t.carol}`).send({})).status).toBe(400);
    const re = await request(app).patch(`/api/v1/onboarding/tasks/${own._id}/reopen`).set('Authorization', `Bearer ${t.carol}`);
    expect(re.status).toBe(200);
    expect((await Checklist.findById(chk._id)).progressPercent).toBe(0);

    const add = await request(app).post(`/api/v1/onboarding/${chk._id}/tasks`).set('Authorization', `Bearer ${t.hr}`)
      .send({ title: 'Security training', category: 'it', roleAssignee: 'employee', dueDate: ymd(5) });
    expect(add.status).toBe(201);
    expect(add.body.data.tasks).toHaveLength(4);

    const list = await request(app).get('/api/v1/onboarding').set('Authorization', `Bearer ${t.hr}`);
    const row = list.body.data.find((x) => x._id === String(chk._id));
    expect(row.employeeId.departmentId.name).toBe('Sales');
    expect(row.totalTasks).toBe(4);

    expect((await request(app).patch(`/api/v1/onboarding/${chk._id}/cancel`).set('Authorization', `Bearer ${t.hr}`).send({ reason: 'Offer withdrawn' })).status).toBe(200);
    expect((await request(app).patch(`/api/v1/onboarding/tasks/${own._id}/complete`).set('Authorization', `Bearer ${t.carol}`).send({})).status).toBe(400);
  });

  it('deactivates only employees still serving notice', async () => {
    await Resignation.updateOne({ _id: bobResignationId }, { officialLastWorkingDay: new Date(Date.now() - DAY) });
    await Employee.updateOne({ _id: e.bob.emp._id }, { status: 'Active' });
    const kept = await request(app).post('/api/v1/offboarding/trigger-deactivation').set('Authorization', 'Bearer ' + t.hr);
    expect(kept.body.data.deactivatedCount).toBe(0);
    expect((await User.findById(e.bob.user._id)).isActive).toBe(true);

    await Employee.updateOne({ _id: e.bob.emp._id }, { status: 'Notice' });
    const gone = await request(app).post('/api/v1/offboarding/trigger-deactivation').set('Authorization', 'Bearer ' + t.hr);
    expect(gone.body.data.deactivatedCount).toBe(1);
    expect((await Employee.findById(e.bob.emp._id)).status).toBe('Resigned');
  });
});
