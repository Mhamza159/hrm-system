/**
 * @file seedProjectsDemo.js
 * @description Walk-through data for the Projects & Timesheets module, built only from the employees
 * that already exist (no users or employees are created). Everything it writes is tagged so it can
 * be removed again without touching real records:
 *   clients  -> email ends with @demo-seed.example
 *   teams    -> code starts with DEMO-
 *   projects -> code starts with DEMO-   (milestones, tasks, timesheets, comments hang off these)
 *   template -> code starts with DEMO-
 *   activity -> audit logs with details.seed === 'projects-demo'
 *
 * Usage (from backend/):
 *   node src/scripts/seedProjectsDemo.js          remove any previous demo data, then seed
 *   node src/scripts/seedProjectsDemo.js --clean  remove the demo data only
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { Client } from '../models/client.model.js';
import { Team } from '../models/team.model.js';
import { Project } from '../models/project.model.js';
import { Milestone } from '../models/milestone.model.js';
import { Task } from '../models/task.model.js';
import { Timesheet } from '../models/timesheet.model.js';
import { Comment } from '../models/comment.model.js';
import { Template } from '../models/template.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { getIsoWeekString, getMondayOfWeek } from '../modules/projects/project.service.js';

const SEED_TAG = 'projects-demo';
const CLIENT_DOMAIN = '@demo-seed.example';
const oid = () => new mongoose.Types.ObjectId();

// ---------------------------------------------------------------- dates, relative to this week
const MONDAY = getMondayOfWeek(new Date());
const day = (offset) => new Date(MONDAY.getTime() + offset * 86400000);
const at = (offset, hour = 10) => new Date(day(offset).getTime() + hour * 3600000);

// ---------------------------------------------------------------- insert with real past dates
// Build through the model (casting, defaults, validation), then write raw so createdAt can be backdated.
const put = async (Model, data, createdAt = new Date()) => {
  const doc = new Model(data);
  await doc.validate();
  const raw = doc.toObject({ depopulate: true });
  raw.createdAt = createdAt;
  raw.updatedAt = data.updatedAt || createdAt;
  await Model.collection.insertOne(raw);
  return raw;
};

// ---------------------------------------------------------------- cleanup
const clean = async () => {
  const projects = await Project.find({ code: /^DEMO-/ }).select('_id').lean();
  const projectIds = projects.map((p) => p._id);
  const tasks = await Task.find({ projectId: { $in: projectIds } }).select('_id').lean();
  const taskIds = tasks.map((t) => t._id);
  const teams = await Team.find({ code: /^DEMO-/ }).select('_id').lean();
  const teamIds = teams.map((t) => t._id);

  const r = {
    timesheets: (await Timesheet.collection.deleteMany({ projectId: { $in: projectIds } })).deletedCount,
    comments: (await Comment.collection.deleteMany({ entityId: { $in: [...projectIds, ...taskIds, ...teamIds] } })).deletedCount,
    tasks: (await Task.collection.deleteMany({ projectId: { $in: projectIds } })).deletedCount,
    milestones: (await Milestone.collection.deleteMany({ projectId: { $in: projectIds } })).deletedCount,
    projects: (await Project.collection.deleteMany({ code: /^DEMO-/ })).deletedCount,
    teams: (await Team.collection.deleteMany({ code: /^DEMO-/ })).deletedCount,
    templates: (await Template.collection.deleteMany({ code: /^DEMO-/ })).deletedCount,
    activity: (await AuditLog.collection.deleteMany({ 'details.seed': SEED_TAG })).deletedCount
  };
  // A demo client is only removed when no real project has been attached to it since
  const demoClients = await Client.find({ email: { $regex: `${CLIENT_DOMAIN.replace('.', '\\.')}$` } }).select('_id').lean();
  let clients = 0;
  for (const c of demoClients) {
    if (!(await Project.exists({ clientId: c._id }))) clients += (await Client.collection.deleteOne({ _id: c._id })).deletedCount;
  }
  r.clients = clients;
  return r;
};

// ---------------------------------------------------------------- seed
const seed = async () => {
  // People: the existing staff, by employee code
  const byCode = async (code) => {
    const e = await Employee.findOne({ employeeCode: code, isDeleted: { $ne: true } }).select('name userId departmentId').lean();
    if (!e?.userId) throw new Error(`Employee ${code} with a login account was not found; seed needs the existing staff.`);
    return { ...e, uid: e.userId };
  };
  const sa = await byCode('EMP-000'); // Super Admin
  const dm = await byCode('EMP-0014'); // Department Manager, Engineering
  const hr = await byCode('EMP-0016'); // HR Manager
  const basit = await byCode('EMP-0015');
  const fahad = await byCode('EMP-0017');
  const husnain = await byCode('EMP-0018');
  const eng = dm.departmentId;

  const activity = [];
  const log = (actor, action, targetModel, targetId, description, when) =>
    activity.push({ actor, action, targetModel, targetId, description, when });

  // ---------------------------------------------------------------- clients
  const clientRows = [
    ['nimbus', 'Ayesha Malik', 'Nimbus Retail', 'PKR', 'Gulberg III, Lahore'],
    ['crescent', 'Dr. Omar Siddiqui', 'Crescent Health', 'USD', 'Dubai Healthcare City'],
    ['indus', 'Kamran Butt', 'Indus Logistics', 'PKR', 'Port Qasim, Karachi']
  ];
  const clients = {};
  for (const [key, name, companyName, currency, address] of clientRows) {
    clients[key] = await put(Client, { name, companyName, email: `${key}${CLIENT_DOMAIN}`, phone: '+92 300 0000000', address, currency }, at(-60));
  }

  // ---------------------------------------------------------------- teams (led by the department manager)
  const member = (emp, role, joined) => ({ employeeId: emp._id, role, joinedAt: day(joined), status: 'active', addedBy: dm.uid });
  const added = (emp, role, joined) => ({ employeeId: emp._id, action: 'added', newRole: role, changedBy: dm.uid, date: day(joined), reason: 'Initial squad setup' });
  const webTeam = await put(Team, {
    name: 'Web Squad', code: 'DEMO-WEB', description: 'Storefronts, portals and web apps', departmentId: eng, leaderId: dm._id,
    members: [member(basit, 'Senior', -63), member(fahad, 'Member', -63)],
    membershipHistory: [added(basit, 'Senior', -63), added(fahad, 'Member', -63)], status: 'active'
  }, at(-63));
  const mobileTeam = await put(Team, {
    name: 'Mobile Squad', code: 'DEMO-MOB', description: 'iOS and Android apps', departmentId: eng, leaderId: dm._id,
    members: [member(husnain, 'Specialist', -45), member(fahad, 'Member', -45)],
    membershipHistory: [added(husnain, 'Specialist', -45), added(fahad, 'Member', -45)], status: 'active'
  }, at(-45));
  log(dm, 'CREATE', 'Team', webTeam._id, 'Created team "Web Squad" (DEMO-WEB)', at(-63));
  log(dm, 'CREATE', 'Team', mobileTeam._id, 'Created team "Mobile Squad" (DEMO-MOB)', at(-45));

  // ---------------------------------------------------------------- projects
  const projects = {};
  const mkProject = async (key, data, createdOffset, actor) => {
    const history = [];
    if (data.teamId) history.push({ action: 'team_assigned', teamId: data.teamId, changedBy: actor.uid, reason: 'Squad assigned at kickoff', timestamp: at(createdOffset, 11) });
    for (const m of data.members || []) history.push({ action: 'member_added', employeeId: m.employeeId, changedBy: actor.uid, reason: 'Added to the project', timestamp: at(createdOffset, 12) });
    projects[key] = await put(Project, { ...data, departmentId: eng, assignmentHistory: history }, at(createdOffset));
    const p = projects[key];
    log(actor, 'CREATE', 'Project', p._id, `Created project "${p.name}" (${p.code})`, at(createdOffset));
    if (data.teamId) log(actor, 'TEAM_ASSIGNED', 'Project', p._id, `Assigned a squad to "${p.name}"`, at(createdOffset, 11));
    if (data.members?.length) log(actor, 'MEMBERS_ASSIGNED', 'Project', p._id, `Added ${data.members.length} member(s) to "${p.name}"`, at(createdOffset, 12));
  };
  const pm = (emp, projectRole, rate = 0) => ({ employeeId: emp._id, projectRole, customHourlyRatePaisa: rate, joinedAt: day(-49) });

  await mkProject('shop', {
    name: 'Nimbus E-commerce Revamp', code: 'DEMO-2026-01', clientId: clients.nimbus._id, teamId: webTeam._id, managerId: dm.uid,
    description: 'New storefront, cart and payments for Nimbus Retail, replacing the 2019 site.',
    priority: 'high', billingType: 'hourly', currency: 'PKR', hourlyBillingRatePaisa: 3500_00, budgetPaisa: 1_500_000_00,
    status: 'active', startDate: day(-49), endDate: day(62), members: [pm(husnain, 'QA')]
  }, -49, dm);
  await mkProject('portal', {
    name: 'Crescent Patient Portal', code: 'DEMO-2026-02', clientId: clients.crescent._id, teamId: mobileTeam._id, managerId: dm.uid,
    description: 'Patient sign-up, doctor calendars and appointment booking for Crescent Health.',
    priority: 'urgent', billingType: 'hourly', currency: 'USD', hourlyBillingRatePaisa: 40_00, budgetPaisa: 25_000_00,
    status: 'active', startDate: day(-28), endDate: day(84)
  }, -28, dm);
  await mkProject('fleet', {
    name: 'Indus Fleet Tracker', code: 'DEMO-2026-03', clientId: clients.indus._id, managerId: sa.uid,
    description: 'Live GPS tracking for 120 delivery trucks. Fixed-price, starts after requirements sign-off.',
    priority: 'medium', billingType: 'fixed', currency: 'PKR', budgetPaisa: 900_000_00,
    status: 'planning', startDate: day(10), endDate: day(100), members: [pm(basit, 'Lead'), pm(fahad, 'Developer')]
  }, -3, sa);
  await mkProject('loyalty', {
    name: 'Nimbus Loyalty App v1', code: 'DEMO-2026-04', clientId: clients.nimbus._id, teamId: webTeam._id, managerId: dm.uid,
    description: 'Points and rewards app, delivered and live.',
    priority: 'medium', billingType: 'hourly', currency: 'PKR', hourlyBillingRatePaisa: 3000_00, budgetPaisa: 600_000_00,
    status: 'completed', startDate: day(-84), endDate: day(-14), actualEndDate: day(-14), progress: 100
  }, -84, dm);

  // ---------------------------------------------------------------- milestones
  const ms = {};
  const mkMilestone = async (key, projectKey, n, data, createdOffset) => {
    const p = projects[projectKey];
    ms[key] = await put(Milestone, { ...data, projectId: p._id, code: `MLS-${p.code}-0${n}`, order: n }, at(createdOffset));
  };
  await mkMilestone('shop1', 'shop', 1, { name: 'Discovery and UX', ownerId: basit._id, startDate: day(-49), dueDate: day(-28), status: 'achieved', achievedAt: day(-29), progress: 100, priority: 'high', deliverables: [{ title: 'Checkout wireframes', isCompleted: true }, { title: 'Design system tokens', isCompleted: true }] }, -49);
  await mkMilestone('shop2', 'shop', 2, { name: 'Storefront build', ownerId: fahad._id, startDate: day(-27), dueDate: day(14), status: 'in_progress', progress: 55, priority: 'high', deliverables: [{ title: 'Listing and product pages', isCompleted: true }, { title: 'Cart and wishlist', isCompleted: false }] }, -27);
  await mkMilestone('shop3', 'shop', 3, { name: 'Payments and launch', ownerId: dm._id, startDate: day(15), dueDate: day(55), status: 'pending', progress: 0, priority: 'urgent', deliverables: [{ title: 'Payment gateway live', isCompleted: false }] }, -27);
  await mkMilestone('portal0', 'portal', 1, { name: 'Kickoff design review', ownerId: husnain._id, startDate: day(-28), dueDate: day(-7), status: 'missed', progress: 60, priority: 'medium' }, -28);
  await mkMilestone('portal1', 'portal', 2, { name: 'Auth and onboarding', ownerId: husnain._id, startDate: day(-21), dueDate: day(7), status: 'in_progress', progress: 50, priority: 'urgent' }, -28);
  await mkMilestone('portal2', 'portal', 3, { name: 'Appointments module', ownerId: fahad._id, startDate: day(8), dueDate: day(40), status: 'pending', progress: 0, priority: 'high' }, -28);
  await mkMilestone('fleet1', 'fleet', 1, { name: 'Requirements sign-off', ownerId: basit._id, startDate: day(10), dueDate: day(20), status: 'pending', progress: 0, priority: 'high' }, -3);
  await mkMilestone('loy1', 'loyalty', 1, { name: 'Rewards engine', ownerId: basit._id, startDate: day(-84), dueDate: day(-42), status: 'achieved', achievedAt: day(-43), progress: 100 }, -84);
  await mkMilestone('loy2', 'loyalty', 2, { name: 'App store release', ownerId: fahad._id, startDate: day(-41), dueDate: day(-14), status: 'achieved', achievedAt: day(-14), progress: 100 }, -84);

  // ---------------------------------------------------------------- tasks
  const tasks = {};
  const counters = {};
  const approved = (offset, notes = 'Looks good, merged.') => ({ decision: 'approved', reviewerId: dm.uid, notes, previousStatus: 'in_review', newStatus: 'completed', createdAt: at(offset, 16) });
  const sub = (title, done, offset) => ({ title, isCompleted: done, ...(done && { completedAt: at(offset, 15) }) });
  const mkTask = async (key, projectKey, data, createdOffset) => {
    const p = projects[projectKey];
    counters[projectKey] = (counters[projectKey] || 0) + 1;
    const id = oid();
    tasks[key] = await put(Task, {
      _id: id, taskCode: `${p.code}-T${String(counters[projectKey]).padStart(2, '0')}`, projectId: p._id, reporterId: p.managerId,
      reviewerId: p.managerId, requiresApproval: true, ...data
    }, at(createdOffset));
    log({ uid: p.managerId }, 'CREATE', 'Task', id, `Created task "${data.title}"`, at(createdOffset));
    if (data.status === 'completed') log({ uid: data.approvedBy || p.managerId }, 'STATUS_CHANGE', 'Task', id, `Approved "${data.title}" and marked it done`, data.completedAt || at(createdOffset + 7));
    if (data.status === 'in_review') log({ uid: data.submittedBy }, 'STATUS_CHANGE', 'Task', id, `Submitted "${data.title}" for review`, data.submittedAt);
  };

  // Nimbus E-commerce Revamp: every state of the workflow
  await mkTask('s1', 'shop', { title: 'Wireframes for checkout flow', milestoneId: ms.shop1._id, assigneeIds: [basit._id], priority: 'high', status: 'completed', startDate: day(-47), dueDate: day(-33), completedAt: at(-32, 16), estimatedHours: 16, progress: 100, submittedBy: basit.uid, submittedAt: at(-33, 17), approvedBy: dm.uid, approvedAt: at(-32, 16), reviewHistory: [approved(-32)], subtasks: [sub('Guest checkout', true, -36), sub('Saved cards', true, -34)] }, -47);
  await mkTask('s2', 'shop', { title: 'Product listing page', milestoneId: ms.shop2._id, assigneeIds: [fahad._id], priority: 'high', status: 'completed', startDate: day(-26), dueDate: day(-9), completedAt: at(-8, 16), estimatedHours: 20, progress: 100, submittedBy: fahad.uid, submittedAt: at(-9, 12), approvedBy: dm.uid, approvedAt: at(-8, 16),
    reviewHistory: [
      { decision: 'changes_requested', reviewerId: dm.uid, notes: 'Filters reset on pagination. Please keep them in the URL.', previousStatus: 'in_review', newStatus: 'in_progress', createdAt: at(-12, 15) },
      { decision: 'resubmitted', reviewerId: dm.uid, notes: 'Filters now live in query params.', previousStatus: 'in_progress', newStatus: 'in_review', createdAt: at(-9, 12) },
      approved(-8, 'Filters work across pages now. Approved.')
    ] }, -26);
  await mkTask('s3', 'shop', { title: 'Cart and wishlist API', description: 'REST endpoints for cart, wishlist and stock reservation.', milestoneId: ms.shop2._id, assigneeIds: [basit._id], priority: 'urgent', status: 'in_review', startDate: day(-14), dueDate: day(5), estimatedHours: 24, progress: 100, submittedBy: basit.uid, submittedAt: at(2, 17), submissionNotes: 'All endpoints done with tests. Postman collection is attached in the comments.', subtasks: [sub('Cart CRUD', true, -6), sub('Wishlist', true, -2), sub('Stock reservation', true, 1)] }, -14);
  await mkTask('s4', 'shop', { title: 'Payment gateway integration', milestoneId: ms.shop3._id, assigneeIds: [fahad._id], priority: 'urgent', status: 'todo', startDate: day(15), dueDate: day(35), estimatedHours: 30, dependencies: [{ taskId: tasks.s3._id, type: 'FS' }], subtasks: [sub('Sandbox keys', false), sub('Webhook handler', false), sub('Refund flow', false)] }, -10);
  await mkTask('s5', 'shop', { title: 'Regression test plan', milestoneId: ms.shop2._id, assigneeIds: [husnain._id], priority: 'medium', status: 'in_progress', startDate: day(-12), dueDate: day(9), estimatedHours: 12, progress: 50, subtasks: [sub('Listing pages', true, -5), sub('Checkout', true, -1), sub('Cart', false), sub('Payments', false)] }, -12);
  await mkTask('s6', 'shop', { title: 'Performance audit', milestoneId: ms.shop3._id, assigneeIds: [basit._id], priority: 'low', status: 'blocked', startDate: day(-3), dueDate: day(12), estimatedHours: 8 }, -5);

  // Crescent Patient Portal
  await mkTask('p1', 'portal', { title: 'Patient sign-up with OTP', milestoneId: ms.portal1._id, assigneeIds: [husnain._id], priority: 'urgent', status: 'completed', startDate: day(-21), dueDate: day(-6), completedAt: at(-6, 16), estimatedHours: 18, progress: 100, submittedBy: husnain.uid, submittedAt: at(-7, 17), approvedBy: dm.uid, approvedAt: at(-6, 16), reviewHistory: [approved(-6, 'OTP expiry and retry limits look right.')] }, -21);
  await mkTask('p2', 'portal', { title: 'Doctor availability calendar', milestoneId: ms.portal2._id, assigneeIds: [fahad._id], priority: 'high', status: 'in_progress', startDate: day(-4), dueDate: day(10), estimatedHours: 18, progress: 30, subtasks: [sub('Weekly slots', true, 1), sub('Leave blocking', false), sub('Time zones', false)] }, -6);
  await mkTask('p3', 'portal', { title: 'Appointment booking API', milestoneId: ms.portal2._id, assigneeIds: [husnain._id], priority: 'high', status: 'todo', startDate: day(11), dueDate: day(30), estimatedHours: 22, dependencies: [{ taskId: tasks.p2._id, type: 'FS' }] }, -6);
  await mkTask('p4', 'portal', { title: 'Weekly HIPAA checklist', description: 'Recurring compliance check: access logs, backups, PHI exports.', assigneeIds: [fahad._id], priority: 'medium', status: 'todo', startDate: day(0), dueDate: day(4), estimatedHours: 1, isRecurring: true, recurrence: { frequency: 'weekly', interval: 1, nextRunDate: day(7), lastGeneratedAt: at(0, 9) } }, -14);

  // Indus Fleet Tracker (planning)
  await mkTask('f1', 'fleet', { title: 'Requirements workshop with Indus ops', milestoneId: ms.fleet1._id, assigneeIds: [basit._id], priority: 'high', status: 'todo', startDate: day(10), dueDate: day(14), estimatedHours: 10 }, -3);
  await mkTask('f2', 'fleet', { title: 'GPS device shortlist', milestoneId: ms.fleet1._id, assigneeIds: [fahad._id], priority: 'medium', status: 'todo', startDate: day(10), dueDate: day(18), estimatedHours: 6 }, -3);

  // Nimbus Loyalty App v1 (completed)
  await mkTask('l1', 'loyalty', { title: 'Points ledger service', milestoneId: ms.loy1._id, assigneeIds: [basit._id], priority: 'high', status: 'completed', startDate: day(-84), dueDate: day(-44), completedAt: at(-44, 16), estimatedHours: 40, progress: 100, submittedBy: basit.uid, submittedAt: at(-45), approvedBy: dm.uid, approvedAt: at(-44, 16), reviewHistory: [approved(-44)] }, -84);
  await mkTask('l2', 'loyalty', { title: 'Rewards catalogue screens', milestoneId: ms.loy2._id, assigneeIds: [fahad._id], priority: 'medium', status: 'completed', startDate: day(-40), dueDate: day(-18), completedAt: at(-17, 16), estimatedHours: 28, progress: 100, submittedBy: fahad.uid, submittedAt: at(-18), approvedBy: dm.uid, approvedAt: at(-17, 16), reviewHistory: [approved(-17)] }, -40);
  await mkTask('l3', 'loyalty', { title: 'Store listing and release', milestoneId: ms.loy2._id, assigneeIds: [fahad._id, basit._id], priority: 'high', status: 'completed', startDate: day(-20), dueDate: day(-14), completedAt: at(-14, 16), estimatedHours: 8, progress: 100, submittedBy: fahad.uid, submittedAt: at(-15), approvedBy: dm.uid, approvedAt: at(-14, 16), reviewHistory: [approved(-14, 'Live on both stores.')] }, -20);

  // Progress, as the auto mode would compute it from tasks
  for (const key of ['shop', 'portal', 'fleet']) {
    const list = Object.values(tasks).filter((t) => String(t.projectId) === String(projects[key]._id));
    const done = list.filter((t) => t.status === 'completed').length;
    await Project.collection.updateOne({ _id: projects[key]._id }, { $set: { progress: list.length ? Math.round((done / list.length) * 100) : 0 } });
  }

  // ---------------------------------------------------------------- timesheets (last two weeks + this week)
  // Weeks: -14 and -7 are past and decided; 0 is this week (today is inside it)
  const sheets = [];
  const entry = (emp, taskKey, offset, hours, note, status, extra = {}) => {
    const t = tasks[taskKey];
    const date = day(offset);
    const p = Object.values(projects).find((x) => String(x._id) === String(t.projectId));
    sheets.push({
      employeeId: emp._id, projectId: p._id, taskId: t._id, date, weekNumber: getIsoWeekString(date), weekStartDate: getMondayOfWeek(date),
      hours, taskDescription: note, isBillable: p.billingType === 'hourly', status,
      ...(status !== 'draft' && { submittedAt: at(Math.floor(offset / 7) * 7 + 4, 18) }),
      ...extra
    });
  };
  const ok = (by, offset) => ({ approvedBy: by.uid, approvedAt: at(offset, 11), decidedBy: by.uid, decidedAt: at(offset, 11) });
  const week = (start, days, fn) => days.forEach((d) => fn(start + d));

  // Basit: two approved weeks, this week submitted and waiting for the manager
  week(-14, [0, 1, 2, 3, 4], (o) => entry(basit, o < -11 ? 'l3' : 's3', o, 7.5, o < -11 ? 'Release checklist and store assets' : 'Cart endpoints and tests', 'approved', ok(dm, -7)));
  week(-7, [0, 1, 2, 3, 4], (o) => entry(basit, 's3', o, 8, 'Wishlist and stock reservation', 'approved', ok(dm, 0)));
  week(0, [0, 1, 2, 3], (o) => entry(basit, o < 2 ? 's3' : 's6', o, o < 2 ? 7 : 6, o < 2 ? 'Review fixes on cart API' : 'Lighthouse runs, waiting on CDN access', 'submitted'));

  // Fahad: approved weeks with one rejected day; this week still a draft (shows in compliance)
  week(-14, [0, 1, 2, 3, 4], (o) => entry(fahad, o < -12 ? 'l3' : 's2', o, 8, o < -12 ? 'Store screenshots and release notes' : 'Listing page filters', 'approved', ok(dm, -7)));
  week(-7, [0, 1, 2, 3], (o) => entry(fahad, 's2', o, 7, 'Filter persistence in URL', 'approved', ok(dm, 0)));
  entry(fahad, 'p2', -3, 11, 'Calendar research', 'rejected', { decidedBy: dm.uid, decidedAt: at(0, 11), rejectionReason:'11h on research looks high for one day. Split it across the days you worked and resubmit.' });
  week(0, [0, 1, 2], (o) => entry(fahad, 'p2', o, 7, 'Weekly slot editor', 'draft'));

  // Husnain: approved weeks, nothing logged this week (shows as missing in compliance)
  week(-14, [0, 1, 2, 3, 4], (o) => entry(husnain, 'p1', o, 8, 'OTP flow and SMS provider', 'approved', ok(dm, -7)));
  week(-7, [0, 1, 2, 3, 4], (o) => entry(husnain, o < -4 ? 'p1' : 's5', o, 7.5, o < -4 ? 'OTP retry limits' : 'Regression cases for listing pages', 'approved', ok(dm, 0)));

  // Huzaifa (the manager) logs too; his own entries are decided by the Super Admin
  week(-7, [1, 3], (o) => entry(dm, 's2', o, 2, 'Code review: listing page', 'approved', ok(sa, 0)));
  week(0, [1, 3], (o) => entry(dm, 's3', o, 1.5, 'Code review: cart API', 'submitted'));

  for (const s of sheets) await put(Timesheet, s, s.submittedAt || at(Math.max(-14, Math.round((s.date - MONDAY) / 86400000)), 19));

  // Actual hours on each task = everything logged against it
  for (const t of Object.values(tasks)) {
    const total = sheets.filter((s) => String(s.taskId) === String(t._id) && s.status !== 'rejected').reduce((n, s) => n + s.hours, 0);
    if (total) await Task.collection.updateOne({ _id: t._id }, { $set: { actualHours: total } });
  }

  // ---------------------------------------------------------------- comments
  const comment = (entityType, entity, author, content, offset, parentId = null) =>
    put(Comment, { entityType, entityId: entity._id, authorId: author.uid, content, parentId }, at(offset, 14));
  await comment('Project', projects.shop, dm, 'Kickoff done with Ayesha from Nimbus. Launch target is end of January; payments are the riskiest part.', -48);
  await comment('Project', projects.portal, sa, 'Crescent needs the sign-up flow demo before their board meeting. Please prioritise OTP.', -27);
  await comment('Task', tasks.s3, basit, 'Ready for review. Postman collection and test report are in the repo under /docs/cart-api.', 2);
  const blocked = await comment('Task', tasks.s6, basit, 'Blocked: Nimbus has not shared CDN credentials yet, so I cannot run Lighthouse against staging.', -2);
  await comment('Task', tasks.s6, dm, 'Emailed Nimbus IT today. Pick up the regression cases with Husnain meanwhile.', -1, blocked._id);
  await Comment.collection.updateOne({ _id: blocked._id }, { $set: { replyCount: 1 } });
  await comment('Task', tasks.s2, dm, 'Filters reset when changing pages. Can we keep them in the query string?', -12);

  // ---------------------------------------------------------------- template, saved from the finished loyalty project
  await put(Template, {
    name: 'Mobile app delivery', code: 'DEMO-TPL-APP', type: 'project', category: 'Mobile', scope: 'department', departmentId: eng,
    description: 'Saved from Nimbus Loyalty App v1: build, review and store release in ten weeks.',
    projectData: {
      defaultDurationDays: 70, estimatedHours: 76, priority: 'medium',
      milestones: [{ name: 'Core features', dayOffset: 42 }, { name: 'App store release', dayOffset: 70 }],
      tasks: [
        { title: 'Backend services', priority: 'high', dayOffset: 0, durationDays: 40, estimatedHours: 40, milestoneName: 'Core features' },
        { title: 'App screens', priority: 'medium', dayOffset: 30, durationDays: 25, estimatedHours: 28, milestoneName: 'App store release' },
        { title: 'Store listing and release', priority: 'high', dayOffset: 62, durationDays: 8, estimatedHours: 8, milestoneName: 'App store release', subtasks: [{ title: 'Screenshots' }, { title: 'Release notes' }] }
      ]
    },
    tags: ['mobile', 'client'], isActive: true, usageCount: 1, lastUsedAt: at(-14), createdById: dm.uid
  }, at(-14));

  // ---------------------------------------------------------------- activity feed
  for (const a of activity) {
    await AuditLog.collection.insertOne({
      actorId: a.actor.uid, actorEmail: 'system', actorRole: 'SYSTEM', action: a.action, module: a.targetModel.toLowerCase(),
      status: 'SUCCESS', severity: 'LOW', category: 'DATA_CHANGE', description: a.description, targetId: a.targetId, targetModel: a.targetModel,
      details: { seed: SEED_TAG }, isArchived: false, createdAt: a.when, updatedAt: a.when
    });
  }

  return {
    clients: clientRows.length, teams: 2, projects: Object.keys(projects).length, milestones: Object.keys(ms).length,
    tasks: Object.keys(tasks).length, timesheets: sheets.length, comments: 6, templates: 1, activity: activity.length,
    people: [sa, dm, hr, basit, fahad, husnain].map((e) => e.name).join(', ')
  };
};

// ---------------------------------------------------------------- run
const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Removed previous demo data:', await clean());
  if (!process.argv.includes('--clean')) console.log('Seeded:', await seed());
  await mongoose.disconnect();
};

main().catch(async (err) => {
  console.error('Demo seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
