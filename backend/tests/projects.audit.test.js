/**
 * Projects & Timesheets audit: timesheet lock-down, scope on every project, task, team, comment
 * and attachment action, filters that cannot widen scope, cascades on archive, template codes,
 * profitability by contract type and private file storage.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Department } from '../src/models/department.model.js';
import { Designation } from '../src/models/designation.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Client } from '../src/models/client.model.js';
import { Project } from '../src/models/project.model.js';
import { Task } from '../src/models/task.model.js';
import { Team } from '../src/models/team.model.js';
import { Timesheet } from '../src/models/timesheet.model.js';
import { Template } from '../src/models/template.model.js';
import { SalaryStructure } from '../src/models/salaryStructure.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { getProjectProfitabilityReport } from '../src/modules/projects/project.service.js';
import { Milestone } from '../src/models/milestone.model.js';
import { notifyUpcomingDeadlines, markMissedMilestones } from '../src/modules/projects/projectNotification.service.js';
import { validatePredecessorsCompleted } from '../src/modules/projects/dependency.service.js';

const API = '/api/v1';
const day = (offset = 0) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  // a weekday close to today, never in the future
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
};

describe('Projects & Timesheets audit', () => {
  let sa, hr, dmA, dmB, empA, empA2, empB;
  let deptA, deptB, client, teamA, projA, projB, taskA1, taskA2, taskB1;
  const as = (u) => ({ Authorization: `Bearer ${jwt.sign({ userId: String(u._id), email: u.email, roles: u.roleNames }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' })}` });

  const person = async (code, roleName, dept, desig) => {
    const role = await Role.findOne({ name: roleName });
    const emp = await Employee.create({ name: `${code} Person`, email: `${code.toLowerCase()}@pa.test`, employeeCode: code, departmentId: dept._id, designationId: desig._id, joiningDate: new Date('2024-01-01'), status: 'Active', employmentType: 'Permanent' });
    const user = await User.create({ email: emp.email, passwordHash: 'x', roles: [role._id], employeeId: emp._id, isActive: true });
    await Employee.updateOne({ _id: emp._id }, { userId: user._id });
    return Object.assign(user, { emp, roleNames: [roleName] });
  };

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_projects_audit'));
    await Promise.all([User, Role, Department, Designation, Employee, Client, Project, Task, Team, Timesheet, Template, Milestone, SalaryStructure].map((m) => m.deleteMany({})));
    await Timesheet.syncIndexes();
    await seedRolesAndAdmin();

    deptA = await Department.create({ name: 'Alpha', code: 'ALP', status: 'Active' });
    deptB = await Department.create({ name: 'Bravo', code: 'BRV', status: 'Active' });
    const desA = await Designation.create({ title: 'Dev A', code: 'DA', departmentId: deptA._id, grade: 'Mid', status: 'Active' });
    const desB = await Designation.create({ title: 'Dev B', code: 'DB', departmentId: deptB._id, grade: 'Mid', status: 'Active' });

    sa = await person('PA-SA', 'Super Admin', deptA, desA);
    hr = await person('PA-HR', 'HR Manager', deptA, desA);
    dmA = await person('PA-DMA', 'Department Manager', deptA, desA);
    dmB = await person('PA-DMB', 'Department Manager', deptB, desB);
    empA = await person('PA-EA', 'Employee', deptA, desA);
    empA2 = await person('PA-EA2', 'Employee', deptA, desA);
    empB = await person('PA-EB', 'Employee', deptB, desB);
    await Employee.updateMany({ _id: { $in: [empA.emp._id, empA2.emp._id] } }, { managerId: dmA.emp._id });

    client = await Client.create({ name: 'Kashif', companyName: 'Acme PK', email: 'acme@pa.test', currency: 'PKR' });
    teamA = await Team.create({ name: 'Alpha Squad', code: 'ASQ', departmentId: deptA._id, leaderId: dmA.emp._id,
      members: [{ employeeId: dmA.emp._id, role: 'Lead' }, { employeeId: empA.emp._id }, { employeeId: empA2.emp._id }] });
    projA = await Project.create({ name: 'Portal', code: 'PRJ-PA-1', clientId: client._id, departmentId: deptA._id, teamId: teamA._id, managerId: dmA._id,
      status: 'active', budgetPaisa: 50000000, hourlyBillingRatePaisa: 500000, members: [{ employeeId: empA.emp._id, customHourlyRatePaisa: 700000 }] });
    projB = await Project.create({ name: 'Billing', code: 'PRJ-PB-1', clientId: client._id, departmentId: deptB._id, managerId: dmB._id, status: 'active',
      members: [{ employeeId: empB.emp._id }] });
    const task = (p, code, extra = {}) => Task.create({ title: code, taskCode: code, projectId: p._id, reporterId: hr._id, status: 'todo', ...extra });
    taskA1 = await task(projA, 'PRJ-PA-1-T01', { assigneeIds: [empA.emp._id], subtasks: [{ title: 'Spec' }] });
    taskA2 = await task(projA, 'PRJ-PA-1-T02', { assigneeIds: [empA.emp._id] });
    taskB1 = await task(projB, 'PRJ-PB-1-T01', { assigneeIds: [empB.emp._id], subtasks: [{ title: 'Other' }] });
  });

  describe('timesheets', () => {
    it('two tasks on one project and day are two entries, and delete-relog-delete never collides', async () => {
      const log = (taskId, hours) => request(app).post(`${API}/timesheets/log`).set(as(empA))
        .send({ projectId: String(projA._id), taskId: String(taskId), date: day(1), hours, taskDescription: 'Work' });
      expect((await log(taskA1._id, 3)).status).toBe(201);
      expect((await log(taskA2._id, 2)).status).toBe(201);
      const entries = await Timesheet.find({ employeeId: empA.emp._id, isDeleted: false }).lean();
      expect(entries.map((e) => e.hours).sort()).toEqual([2, 3]);

      const t2 = entries.find((e) => String(e.taskId) === String(taskA2._id));
      expect((await request(app).delete(`${API}/timesheets/${t2._id}`).set(as(empA))).status).toBe(200);
      const again = await log(taskA2._id, 1);
      expect(again.status).toBe(201);
      expect((await request(app).delete(`${API}/timesheets/${again.body.data._id}`).set(as(empA))).status).toBe(200);
    });

    it('the owner cannot approve their own entry by editing it, nor change it once submitted', async () => {
      const entry = await Timesheet.findOne({ employeeId: empA.emp._id, taskId: taskA1._id, isDeleted: false });
      const forged = await request(app).put(`${API}/timesheets/${entry._id}`).set(as(empA))
        .send({ hours: 4, status: 'approved', approvedBy: String(dmA._id), employeeId: String(empA2.emp._id) });
      expect(forged.status).toBe(200);
      const after = await Timesheet.findById(entry._id).lean();
      expect(after.status).toBe('draft');
      expect(after.approvedBy ?? null).toBeNull();
      expect(String(after.employeeId)).toBe(String(empA.emp._id));
      expect(after.hours).toBe(4);

      expect((await request(app).post(`${API}/timesheets/submit`).set(as(empA)).send({ weekStartDate: day(1) })).status).toBe(200);
      expect((await request(app).put(`${API}/timesheets/${entry._id}`).set(as(empA)).send({ hours: 12 })).status).toBe(400);
      expect((await request(app).delete(`${API}/timesheets/${entry._id}`).set(as(empA))).status).toBe(400);
    });

    it('a draft cannot be decided; a submitted one can', async () => {
      const draft = await Timesheet.create({ employeeId: empA2.emp._id, projectId: projA._id, date: new Date(day(2)), weekNumber: 'W', weekStartDate: new Date(day(2)), hours: 2, taskDescription: 'Review', status: 'draft' });
      expect((await request(app).patch(`${API}/timesheets/${draft._id}/decide`).set(as(dmA)).send({ decision: 'approved' })).status).toBe(400);
      const sent = await Timesheet.findOne({ employeeId: empA.emp._id, status: 'submitted' });
      expect((await request(app).patch(`${API}/timesheets/${sent._id}/decide`).set(as(dmA)).send({ decision: 'approved' })).status).toBe(200);
    });

    it('a filter cannot widen the approval queue or the utilisation report', async () => {
      await Timesheet.create({ employeeId: empB.emp._id, projectId: projB._id, date: new Date(day(3)), weekNumber: 'W', weekStartDate: new Date(day(3)), hours: 5, taskDescription: 'Billing work', status: 'submitted' });
      const queue = await request(app).get(`${API}/timesheets/pending?employeeId=${empB.emp._id}`).set(as(dmA));
      expect(queue.status).toBe(200);
      expect(queue.body.data.every((t) => String(t.employeeId?._id || t.employeeId) !== String(empB.emp._id))).toBe(true);

      await Timesheet.create({ employeeId: empB.emp._id, projectId: projB._id, date: new Date(day(4)), weekNumber: 'W', weekStartDate: new Date(day(4)), hours: 6, taskDescription: 'Billing work', status: 'approved' });
      const util = await request(app).get(`${API}/reports/utilization?departmentId=${deptB._id}`).set(as(empA));
      expect(util.status).toBe(200);
      expect(util.body.data.breakdown.every((r) => String(r.employeeId) === String(empA.emp._id))).toBe(true);
    });

    it('time can be logged for today but never for a future day, by any route', async () => {
      // day(-2) is two UTC days ahead, so it is in the future in Asia/Karachi at any hour
      const future = day(-2);
      const todayPk = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
      const log = (date) => request(app).post(`${API}/timesheets/log`).set(as(empA))
        .send({ projectId: String(projA._id), taskId: String(taskA2._id), date, hours: 1, taskDescription: 'Future check' });

      const ahead = await log(future);
      expect(ahead.status).toBe(400);
      expect(ahead.body.message).toMatch(/today or earlier/);

      const now = await log(todayPk);
      expect(now.status).toBe(201);
      const moved = await request(app).put(`${API}/timesheets/${now.body.data._id}`).set(as(empA)).send({ date: future });
      expect(moved.status).toBe(400);

      // A future draft that already exists (written before the rule) blocks the week submit with a clear message
      const stale = await Timesheet.create({ employeeId: empA.emp._id, projectId: projA._id, taskId: taskA1._id, date: new Date(future), weekNumber: 'W', weekStartDate: new Date(future), hours: 2, taskDescription: 'Logged early', status: 'draft' });
      const submit = await request(app).post(`${API}/timesheets/submit`).set(as(empA)).send({ weekStartDate: future });
      expect(submit.status).toBe(400);
      expect(submit.body.message).toMatch(/dated after today/);

      await Timesheet.deleteMany({ _id: { $in: [stale._id, now.body.data._id] } });
    });

    it('hours on a non-billable project are never billable, by log or by edit', async () => {
      const internal = await Project.create({ name: 'Internal tooling', code: 'PRJ-PA-NB', clientId: client._id, departmentId: deptA._id, teamId: teamA._id, managerId: dmA._id, status: 'active', billingType: 'non_billable' });
      const res = await request(app).post(`${API}/timesheets/log`).set(as(empA2))
        .send({ projectId: String(internal._id), date: day(1), hours: 2, taskDescription: 'Internal work', isBillable: true });
      expect(res.status).toBe(201);
      expect((await Timesheet.findById(res.body.data._id).lean()).isBillable).toBe(false);

      expect((await request(app).put(`${API}/timesheets/${res.body.data._id}`).set(as(empA2)).send({ isBillable: true })).status).toBe(200);
      expect((await Timesheet.findById(res.body.data._id).lean()).isBillable).toBe(false);

      await Timesheet.deleteOne({ _id: res.body.data._id });
      await Project.deleteOne({ _id: internal._id });
    });

    it('someone removed from the team can no longer log time through it', async () => {
      const alone = await Project.create({ name: 'Squad only', code: 'PRJ-PA-SQ', clientId: client._id, departmentId: deptA._id, teamId: teamA._id, managerId: dmA._id, status: 'active' });
      const log = () => request(app).post(`${API}/timesheets/log`).set(as(empA2)).send({ projectId: String(alone._id), date: day(1), hours: 1, taskDescription: 'Squad work' });
      expect((await log()).status).toBe(201);
      await Team.updateOne({ _id: teamA._id, 'members.employeeId': empA2.emp._id }, { $set: { 'members.$.status': 'inactive' } });
      expect((await log()).status).toBe(403);
      await Team.updateOne({ _id: teamA._id, 'members.employeeId': empA2.emp._id }, { $set: { 'members.$.status': 'active' } });
    });
  });

  describe('projects', () => {
    it('ignores fields a project form may not set', async () => {
      const res = await request(app).put(`${API}/projects/${projA._id}`).set(as(hr)).send({ description: 'New text', isDeleted: true, members: [], assignmentHistory: [] });
      expect(res.status).toBe(200);
      const p = await Project.findById(projA._id).lean();
      expect(p.isDeleted).toBe(false);
      expect(p.members).toHaveLength(1);
      expect(p.description).toBe('New text');
    });

    it('a department manager cannot touch another department\'s project, even by id', async () => {
      expect((await request(app).put(`${API}/projects/${projB._id}/archive`).set(as(dmA)).send({})).status).toBe(403);
      expect((await request(app).delete(`${API}/projects/${projB._id}`).set(as(dmA))).status).toBe(403);
      expect((await request(app).put(`${API}/projects/${projB._id}/members`).set(as(dmA)).send({ members: [{ employeeId: String(empA.emp._id) }] })).status).toBe(403);
      const list = await request(app).get(`${API}/projects?departmentId=${deptB._id}`).set(as(dmA));
      expect(list.body.data.every((p) => String(p.departmentId?._id || p.departmentId) === String(deptA._id))).toBe(true);
    });

    it('members see the project but not its budget or rates', async () => {
      const own = await request(app).get(`${API}/projects/${projA._id}`).set(as(empA));
      expect(own.status).toBe(200);
      expect(own.body.data.budgetPaisa).toBeUndefined();
      expect(own.body.data.members[0].customHourlyRatePaisa).toBeUndefined();
      expect((await request(app).get(`${API}/projects/${projB._id}`).set(as(empA))).status).toBe(403);
    });

    it('archiving pauses recurring tasks and sends back submitted time; restore brings back the old status', async () => {
      const p = await Project.create({ name: 'Archive me', code: 'PRJ-PA-AR', clientId: client._id, departmentId: deptA._id, managerId: dmA._id, status: 'on_hold', members: [{ employeeId: empA.emp._id }] });
      const rec = await Task.create({ title: 'Weekly sync', taskCode: 'PRJ-PA-AR-T01', projectId: p._id, reporterId: hr._id, isRecurring: true, recurrence: { frequency: 'weekly', nextRunDate: new Date() } });
      const ts = await Timesheet.create({ employeeId: empA.emp._id, projectId: p._id, date: new Date(day(5)), weekNumber: 'W', weekStartDate: new Date(day(5)), hours: 1, taskDescription: 'Archive work', status: 'submitted' });
      expect((await request(app).put(`${API}/projects/${p._id}/archive`).set(as(hr)).send({ reason: 'Paused by client' })).status).toBe(200);
      expect((await Task.findById(rec._id).lean()).recurrence.paused).toBe(true);
      expect((await Timesheet.findById(ts._id).lean()).status).toBe('rejected');
      expect((await request(app).post(`${API}/tasks`).set(as(hr)).send({ title: 'Late', projectId: String(p._id) })).status).toBe(400);
      expect((await request(app).put(`${API}/projects/${p._id}/restore`).set(as(hr)).send({})).status).toBe(200);
      const back = await Project.findById(p._id).lean();
      expect(back.status).toBe('on_hold');
      expect((await Task.findById(rec._id).lean()).recurrence.paused).toBe(false);
    });
  });

  describe('tasks', () => {
    it('an employee cannot tick or submit someone else\'s task', async () => {
      const sub = taskB1.subtasks[0]._id;
      expect((await request(app).patch(`${API}/tasks/${taskB1._id}/subtasks/${sub}/toggle`).set(as(empA)).send({})).status).toBe(403);
      expect((await request(app).put(`${API}/tasks/${taskB1._id}/submit-review`).set(as(empA)).send({})).status).toBe(403);
      const own = await request(app).patch(`${API}/tasks/${taskA1._id}/subtasks/${taskA1.subtasks[0]._id}/toggle`).set(as(empA)).send({});
      expect(own.status).toBe(200);
    });

    it('a department manager cannot delete another department\'s task or move one into it', async () => {
      expect((await request(app).delete(`${API}/tasks/${taskB1._id}`).set(as(dmA))).status).toBe(403);
      expect((await request(app).put(`${API}/tasks/${taskA2._id}`).set(as(dmA)).send({ projectId: String(projB._id) })).status).toBe(403);
    });

    it('a new task starts open and cannot be created approved', async () => {
      const res = await request(app).post(`${API}/tasks`).set(as(hr)).send({ title: 'Ship it', projectId: String(projA._id), status: 'completed', approvedBy: String(hr._id) });
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('todo');
      expect(res.body.data.approvedBy ?? null).toBeNull();
    });
  });

  describe('teams, comments, attachments and search', () => {
    it('a department manager cannot edit or archive another department\'s team', async () => {
      const teamB = await Team.create({ name: 'Bravo Squad', code: 'BSQ', departmentId: deptB._id, leaderId: dmB.emp._id, members: [{ employeeId: dmB.emp._id, role: 'Lead' }] });
      expect((await request(app).patch(`${API}/teams/${teamB._id}`).set(as(dmA)).send({ description: 'mine now' })).status).toBe(403);
      expect((await request(app).patch(`${API}/teams/${teamB._id}/archive`).set(as(dmA)).send({ reason: 'x' })).status).toBe(403);
    });

    it('comments and files follow the record: no posting or reading on a project you cannot see', async () => {
      const post = await request(app).post(`${API}/comments`).set(as(empA)).send({ entityType: 'Project', entityId: String(projB._id), content: 'Hello from outside' });
      expect(post.status).toBe(403);
      const ok = await request(app).post(`${API}/comments`).set(as(empA)).send({ entityType: 'Task', entityId: String(taskA1._id), content: 'Picking this up' });
      expect(ok.status).toBe(201);
      expect((await request(app).get(`${API}/comments?entityType=Project&entityId=${projB._id}`).set(as(empA))).status).toBe(403);
      expect((await request(app).get(`${API}/attachments`).set(as(empA))).status).toBe(400);
    });

    it('project files are not served publicly', async () => {
      expect((await request(app).get('/uploads/attachments/anything.pdf')).status).toBe(404);
      expect((await request(app).get('/uploads/resumes/anything.pdf')).status).toBe(404);
    });

    it('search treats text literally and gives employees no staff directory', async () => {
      const res = await request(app).get(`${API}/projects/search/global?q=${encodeURIComponent('(a+)+$')}`).set(as(empA));
      expect(res.status).toBe(200);
      const people = await request(app).get(`${API}/projects/search/global?q=Person`).set(as(empA));
      expect(people.body.data.results.members).toHaveLength(0);
      expect(people.body.data.results.projects.every((p) => String(p._id) !== String(projB._id))).toBe(true);
    });
  });

  describe('templates and profitability', () => {
    it('a project from a template gets real task codes, and a department manager stays in their department', async () => {
      const tpl = await Template.create({ name: 'Launch', code: 'TPL-LAUNCH', type: 'project', createdById: hr._id,
        projectData: { defaultDurationDays: 20, milestones: [{ name: 'Beta', dayOffset: 10 }], tasks: [{ title: 'Plan', dayOffset: 0, milestoneName: 'Beta', subtasks: [{ title: 'Kickoff' }] }] } });
      const body = { name: 'From template', clientId: String(client._id), departmentId: String(deptB._id), managerId: String(dmA._id), startDate: day(0) };
      expect((await request(app).post(`${API}/projects/templates/${tpl._id}/instantiate-project`).set(as(dmA)).send(body)).status).toBe(403);
      const res = await request(app).post(`${API}/projects/templates/${tpl._id}/instantiate-project`).set(as(hr)).send(body);
      expect(res.status).toBe(201);
      expect(res.body.data.tasks[0].taskCode).toMatch(/^PRJ-.*-T01$/);
      expect(res.body.data.tasks[0].taskCode).not.toContain('undefined');
    });

    it('fixed-price revenue is earned with progress; non-billable earns nothing; foreign currency has no PKR margin', async () => {
      const fixed = await Project.create({ name: 'Fixed', code: 'PRJ-PA-FX', clientId: client._id, departmentId: deptA._id, managerId: dmA._id, billingType: 'fixed', budgetPaisa: 100000000, progress: 40, progressMode: 'manual' });
      const usd = await Project.create({ name: 'Usd', code: 'PRJ-PA-USD', clientId: client._id, departmentId: deptA._id, managerId: dmA._id, currency: 'USD', hourlyBillingRatePaisa: 5000 });
      const report = await getProjectProfitabilityReport({ user: { _id: sa._id, roles: [{ name: 'Super Admin' }] } });
      const f = report.find((r) => String(r.projectId) === String(fixed._id));
      expect(f.totalRevenuePaisa).toBe(40000000);
      expect(f.revenueBasis).toBe('contract_progress');
      const u = report.find((r) => String(r.projectId) === String(usd._id));
      expect(u.marginComparable).toBe(false);
      expect(u.grossProfitPaisa).toBeNull();
    });
  });

  describe('approval history and report breakdowns', () => {
    it('a rejection keeps who decided it, and the decided list stays in the approver\'s scope', async () => {
      const sent = await Timesheet.create({ employeeId: empA2.emp._id, projectId: projA._id, date: new Date(day(5)), weekNumber: 'W', weekStartDate: new Date(day(5)), hours: 3, taskDescription: 'Docs', status: 'submitted' });
      const res = await request(app).patch(`${API}/timesheets/${sent._id}/decide`).set(as(dmA)).send({ decision: 'rejected', rejectionReason: 'Split by task' });
      expect(res.status).toBe(200);
      const after = await Timesheet.findById(sent._id).lean();
      expect(String(after.decidedBy)).toBe(String(dmA._id));
      expect(after.decidedAt).toBeTruthy();
      expect(after.approvedBy ?? null).toBeNull();

      const list = await request(app).get(`${API}/timesheets/decided`).set(as(dmA));
      expect(list.status).toBe(200);
      expect(list.body.data.some((t) => String(t._id) === String(sent._id) && t.decidedBy?.email === dmA.email)).toBe(true);
      expect(list.body.data.every((t) => String(t.employeeId?._id) !== String(empB.emp._id))).toBe(true);
      const widened = await request(app).get(`${API}/timesheets/decided?employeeId=${empB.emp._id}&status=approved`).set(as(dmA));
      expect(widened.status).toBe(200);
      expect(widened.body.data).toHaveLength(0);
      expect((await request(app).get(`${API}/timesheets/decided?status=bogus`).set(as(dmA))).status).toBe(400);
    });

    it('the compliance trend returns the weeks asked for', async () => {
      const res = await request(app).get(`${API}/timesheets/compliance-trend?weeks=3`).set(as(hr));
      expect(res.status).toBe(200);
      expect(res.body.data.weeks).toHaveLength(3);
      for (const w of res.body.data.weeks) expect(w.compliant + w.missing).toBe(w.totalEmployees);
      expect(typeof res.body.data.lastSubmitted).toBe('object');
      const missing = await request(app).get(`${API}/timesheets/missing`).set(as(hr));
      expect(missing.body.data.roster.length).toBe(missing.body.data.totalEmployees);
    });

    it('utilization by project adds up to the totals', async () => {
      const res = await request(app).get(`${API}/reports/utilization`).set(as(sa));
      expect(res.status).toBe(200);
      const { summary, byProject, trend } = res.body.data;
      expect(byProject.length).toBeGreaterThan(0);
      expect(byProject.reduce((a, p) => a + p.totalHours, 0)).toBeCloseTo(summary.totalLoggedHours, 2);
      expect(trend.reduce((a, w) => a + w.billableHours + w.nonBillableHours, 0)).toBeCloseTo(summary.totalLoggedHours, 2);
    });

    it('profitability member costs add up to the labour cost', async () => {
      await SalaryStructure.create({ employeeId: empA.emp._id, basicSalary: 6000000, basicSalaryPaisa: 6000000, grossSalary: 9000000, grossSalaryPaisa: 9000000,
        netSalary: 8500000, netSalaryPaisa: 8500000, effectiveFrom: new Date('2025-01-01'), status: 'active' });
      const report = await getProjectProfitabilityReport({ user: { _id: sa._id, roles: [{ name: 'Super Admin' }] } });
      const a = report.find((r) => String(r.projectId) === String(projA._id));
      expect(a.totalLaborCostPaisa).toBeGreaterThan(0);
      for (const r of report) {
        expect(r.members.reduce((s, m) => s + m.costPaisa, 0)).toBe(r.totalLaborCostPaisa);
        expect(r.monthly.reduce((s, m) => s + m.costPaisa, 0)).toBe(r.totalLaborCostPaisa);
      }
    });
  });

  describe('automation', () => {
    it('sends the 24-hour reminder once per due date, and again when the date moves', async () => {
      const due = new Date(Date.now() + 6 * 3600 * 1000);
      const t = await Task.create({ title: 'Soon', taskCode: 'PRJ-PA-1-T90', projectId: projA._id, reporterId: hr._id, status: 'todo', dueDate: due, assigneeIds: [empA.emp._id] });
      await notifyUpcomingDeadlines();
      expect(String((await Task.findById(t._id).lean()).deadlineAlertedFor)).toBe(String(due));
      const again = await notifyUpcomingDeadlines();
      expect(again.alertCount).toBe(0);
      const moved = new Date(Date.now() + 8 * 3600 * 1000);
      await Task.updateOne({ _id: t._id }, { dueDate: moved });
      await notifyUpcomingDeadlines();
      expect(String((await Task.findById(t._id).lean()).deadlineAlertedFor)).toBe(String(moved));
    });

    it('marks overdue open milestones missed and leaves achieved ones alone', async () => {
      const past = new Date(Date.now() - 2 * 86400000);
      const open = await Milestone.create({ name: 'Late', code: 'MS-LATE', projectId: projA._id, dueDate: past, status: 'in_progress' });
      const done = await Milestone.create({ name: 'Done', code: 'MS-DONE', projectId: projA._id, dueDate: past, status: 'achieved' });
      await markMissedMilestones();
      expect((await Milestone.findById(open._id).lean()).status).toBe('missed');
      expect((await Milestone.findById(done._id).lean()).status).toBe('achieved');
    });

    it('a cancelled predecessor does not block completion, an open one does', async () => {
      const cancelled = await Task.create({ title: 'Dropped', taskCode: 'PRJ-PA-1-T91', projectId: projA._id, reporterId: hr._id, status: 'cancelled' });
      const open = await Task.create({ title: 'Open', taskCode: 'PRJ-PA-1-T92', projectId: projA._id, reporterId: hr._id, status: 'todo' });
      await expect(validatePredecessorsCompleted({ dependencies: [{ taskId: cancelled._id, type: 'FS' }] })).resolves.toBeUndefined();
      await expect(validatePredecessorsCompleted({ dependencies: [{ taskId: open._id, type: 'FS' }] })).rejects.toThrow(/predecessor/);
    });

    it('a blocked task cannot be sent for review by any route: submit, status change or the last checklist tick', async () => {
      const pred = await Task.create({ title: 'Pred', taskCode: 'PRJ-PA-1-T93', projectId: projA._id, reporterId: hr._id, status: 'todo' });
      const blocked = await Task.create({ title: 'Blocked', taskCode: 'PRJ-PA-1-T94', projectId: projA._id, reporterId: hr._id, status: 'in_progress',
        requiresApproval: true, assigneeIds: [empA.emp._id], subtasks: [{ title: 'Only item' }], dependencies: [{ taskId: pred._id, type: 'FS' }] });

      const submit = await request(app).put(`${API}/tasks/${blocked._id}/submit-review`).set(as(empA)).send({ notes: 'Done' });
      expect(submit.status).toBe(400);
      expect(submit.body.message).toMatch(/Required predecessor dependencies/);

      const move = await request(app).put(`${API}/tasks/${blocked._id}`).set(as(sa)).send({ status: 'in_review' });
      expect(move.status).toBe(400);

      const sub = blocked.subtasks[0]._id;
      await request(app).patch(`${API}/tasks/${blocked._id}/subtasks/${sub}/toggle`).set(as(empA)).send({ isCompleted: true });
      expect((await Task.findById(blocked._id).lean()).status).toBe('in_progress');

      await Task.updateOne({ _id: pred._id }, { status: 'completed' });
      const ok = await request(app).put(`${API}/tasks/${blocked._id}/submit-review`).set(as(empA)).send({ notes: 'Done' });
      expect(ok.status).toBe(200);
    });
  });
});
