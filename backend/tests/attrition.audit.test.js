/**
 * @file attrition.audit.test.js
 * @description Attrition (M17) audit: engine signals, PBAC by permission scope, Leaving override,
 * stale-score cleanup, transition-only alerts, snapshots, actions + reminders, AI insight
 * (mocked LLM, no PII, cache, fallback), model settings and the backtest.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Department } from '../src/models/department.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { EmployeeHistory } from '../src/models/employeeHistory.model.js';
import { AttritionScore } from '../src/models/attritionScore.model.js';
import { AttritionSnapshot } from '../src/models/attritionSnapshot.model.js';
import { RetentionAction } from '../src/models/retentionAction.model.js';
import { Notification } from '../src/models/notification.model.js';
import { Setting } from '../src/models/setting.model.js';
import Resignation from '../src/models/resignation.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import { scoreSignals, DEFAULT_MODEL } from '../src/modules/attrition/attrition.engine.js';
import { sendActionReminders } from '../src/modules/attrition/attrition.service.js';
import { buildProfile } from '../src/modules/attrition/attrition.ai.js';
import { migrateAttritionNotes } from '../src/scripts/migrateAttritionNotes.js';

const DAY = 86400000;
const monthsAgo = (m) => new Date(Date.now() - m * 30.44 * DAY);

const baseSignals = {
  joiningDate: monthsAgo(20),
  isProbation: false,
  absent90: 0,
  late90: 0,
  absentPrev90: 0,
  latePrev90: 0,
  leaveDays90: 0,
  leaveDaysPrev90: 0,
  bridgeLeaves90: 0,
  lastRaiseAt: monthsAgo(3),
  lastMoveAt: monthsAgo(3),
  lastRating: 4,
  prevRating: 4,
  lastReviewAt: monthsAgo(3),
  orgHasReviews: true,
  orgUsesRecognition: true,
  orgUsesSurveys: false,
  recognition180: 2,
  surveys180: 0,
  teamSize: 10,
  peerExits180: 0,
  managerLeaving: false,
  isLeaving: false,
  leavingDetail: ''
};

describe('Attrition engine (pure scoring)', () => {
  it('a healthy profile is Low; stagnation pushes it up; a raise or promotion pulls it down', () => {
    const healthy = scoreSignals(baseSignals, DEFAULT_MODEL);
    expect(healthy.riskLevel).toBe('Low');

    const stuck = scoreSignals({ ...baseSignals, lastRaiseAt: monthsAgo(26), lastMoveAt: monthsAgo(44), absent90: 4, late90: 8 }, DEFAULT_MODEL);
    expect(stuck.riskScore).toBeGreaterThan(healthy.riskScore + 30);
    const f = Object.fromEntries(stuck.factors.map((x) => [x.key, x]));
    expect(f.compensation.value).toBe(1);
    expect(f.growth.value).toBe(1);

    const promoted = scoreSignals({ ...baseSignals, lastRaiseAt: monthsAgo(26), lastMoveAt: monthsAgo(1), absent90: 4, late90: 8 }, DEFAULT_MODEL);
    expect(promoted.riskScore).toBeLessThan(stuck.riskScore);
  });

  it('factor points add up to the score and weights renormalise when a signal has no data', () => {
    const r = scoreSignals({ ...baseSignals, orgUsesRecognition: false, lastRating: null, orgHasReviews: false, absent90: 2 }, DEFAULT_MODEL);
    const eng = r.factors.find((x) => x.key === 'engagement');
    const perf = r.factors.find((x) => x.key === 'performance');
    expect(eng.scored).toBe(false);
    expect(perf.scored).toBe(false);
    const weightSum = r.factors.reduce((a, x) => a + x.weight, 0);
    expect(Math.round(weightSum)).toBe(100);
    expect(Math.abs(r.factors.reduce((a, x) => a + x.points, 0) - r.riskScore)).toBeLessThanOrEqual(1);
  });

  it('a resignation in progress overrides the prediction with Leaving', () => {
    const r = scoreSignals({ ...baseSignals, isLeaving: true, leavingDetail: 'resignation submitted' }, DEFAULT_MODEL);
    expect(r).toMatchObject({ riskLevel: 'Leaving', riskScore: 100, confirmedLeaving: true });
  });

  it('model weights change the outcome', () => {
    const s = { ...baseSignals, absent90: 4, late90: 8 };
    const a = scoreSignals(s, DEFAULT_MODEL);
    const heavy = { ...DEFAULT_MODEL, weights: { ...DEFAULT_MODEL.weights, attendance: 50, compensation: 5, growth: 5, performance: 5, engagement: 10, leavePattern: 10, tenure: 10, teamTurnover: 5 } };
    expect(scoreSignals(s, heavy).riskScore).toBeGreaterThan(a.riskScore);
  });

  it('the AI profile carries no identifying data', () => {
    const r = scoreSignals(baseSignals, DEFAULT_MODEL);
    const profile = JSON.stringify(buildProfile({ ...r, employeeId: 'x', name: 'Ali Raza', email: 'a@b.pk' }));
    expect(profile).not.toMatch(/Ali Raza|a@b\.pk|employeeId/);
  });
});

describe('Attrition API audit', () => {
  let hr, analyst, mgr, emp;
  let tHR, tAnalyst, tMgr, tEmp;
  let eng, sales, stuck, fresh, salesEmp, leaver, gone;

  const token = (u) => jwt.sign({ userId: String(u._id), email: u.email, roles: [] }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
  const api = (t) => ({
    get: (url) => request(app).get(`/api/v1/attrition${url}`).set('Authorization', `Bearer ${t}`),
    post: (url, b) => request(app).post(`/api/v1/attrition${url}`).set('Authorization', `Bearer ${t}`).send(b),
    patch: (url, b) => request(app).patch(`/api/v1/attrition${url}`).set('Authorization', `Bearer ${t}`).send(b),
    put: (url, b) => request(app).put(`/api/v1/attrition${url}`).set('Authorization', `Bearer ${t}`).send(b)
  });

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_attrition_audit'));
    await Promise.all(
      [User, Role, Department, Employee, Attendance, EmployeeHistory, AttritionScore, AttritionSnapshot, RetentionAction, Notification, Setting, Resignation].map((m) =>
        m.deleteMany({})
      )
    );
    await seedRolesAndAdmin();
    const roleOf = (name) => Role.findOne({ name });
    const analystRole = await Role.create({
      name: 'Retention Analyst',
      description: 'Custom role with company-wide attrition access',
      permissions: [
        { action: 'attrition.view', subject: 'Attrition', scope: 'all' },
        { action: 'attrition.manage', subject: 'Attrition', scope: 'all' }
      ]
    });

    eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    sales = await Department.create({ name: 'Sales', code: 'SLS' });
    const mkUser = async (email, role) => User.create({ email, passwordHash: 'x', isActive: true, roles: [role._id] });
    hr = await mkUser('hr@att.pk', await roleOf('HR Manager'));
    analyst = await mkUser('analyst@att.pk', analystRole);
    mgr = await mkUser('mgr@att.pk', await roleOf('Department Manager'));
    emp = await mkUser('emp@att.pk', await roleOf('Employee'));

    const mkEmp = (code, data) =>
      Employee.create({ employeeCode: code, name: code, email: `${code}@att.pk`, status: 'Active', joiningDate: monthsAgo(30), ...data });
    const mgrEmp = await mkEmp('MGR', { departmentId: eng._id, userId: mgr._id, joiningDate: monthsAgo(6) });
    stuck = await mkEmp('STUCK', { departmentId: eng._id, managerId: mgrEmp._id });
    fresh = await mkEmp('FRESH', { departmentId: eng._id, managerId: mgrEmp._id, joiningDate: monthsAgo(8) });
    salesEmp = await mkEmp('SALES', { departmentId: sales._id, joiningDate: monthsAgo(8) });
    leaver = await mkEmp('LEAVER', { departmentId: sales._id });
    gone = await mkEmp('GONE', { departmentId: sales._id });
    await User.updateOne({ _id: mgr._id }, { employeeId: mgrEmp._id });

    for (let i = 1; i <= 4; i++) await Attendance.create({ employeeId: stuck._id, date: new Date(Date.now() - i * 3 * DAY), status: 'absent' });
    for (let i = 1; i <= 8; i++) await Attendance.create({ employeeId: stuck._id, date: new Date(Date.now() - (i * 3 + 1) * DAY), status: 'late', isLate: true });
    await EmployeeHistory.create({ employeeId: fresh._id, eventType: 'Salary Revision', effectiveDate: monthsAgo(1) });
    await Resignation.create({
      employeeId: leaver._id,
      submissionDate: new Date(),
      intendedLastWorkingDay: new Date(Date.now() + 30 * DAY),
      reason: 'better_opportunity',
      status: 'submitted'
    });

    [tHR, tAnalyst, tMgr, tEmp] = [hr, analyst, mgr, emp].map(token);
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await mongoose.disconnect();
  });

  it('a custom role with attrition.view/manage (scope all) can recalculate and read; Employee is blocked', async () => {
    const calc = await api(tAnalyst).post('/calculate');
    expect(calc.status).toBe(200);
    expect(calc.body.data.evaluatedCount).toBe(7); // 6 employees + manager
    expect(calc.body.data.leavingCount).toBe(1);
    expect((await api(tAnalyst).get('/scores?limit=50')).body.meta.total).toBe(7);
    expect((await api(tEmp).get('/scores')).status).toBe(403);
    expect((await api(tEmp).get('/summary')).status).toBe(403);
  });

  it('Notice/resignation shows as Leaving; people who left lose their live score', async () => {
    const l = await AttritionScore.findOne({ employeeId: leaver._id }).lean();
    expect(l.riskLevel).toBe('Leaving');
    await Employee.updateOne({ _id: gone._id }, { status: 'Terminated' });
    const calc = await api(tHR).post('/calculate');
    expect(calc.body.data.removedCount).toBe(1);
    expect(await AttritionScore.exists({ employeeId: gone._id })).toBeNull();
  });

  it('one snapshot per employee per day, and alerts only on a new High / Leaving', async () => {
    expect(await AttritionSnapshot.countDocuments({ employeeId: stuck._id })).toBe(1);
    const stuckScore = await AttritionScore.findOne({ employeeId: stuck._id }).lean();
    expect(['High', 'Medium']).toContain(stuckScore.riskLevel);
    const leavingAlerts = await Notification.countDocuments({ userId: hr._id, module: 'attrition', title: /LEAVER is leaving/ });
    expect(leavingAlerts).toBe(1); // second run did not repeat it
  });

  it('a team-scope manager sees and recalculates only their own people', async () => {
    const list = await api(tMgr).get('/scores?limit=50');
    expect(list.status).toBe(200);
    const codes = list.body.data.map((s) => s.employeeId.employeeCode).sort();
    expect(codes).toEqual(['FRESH', 'MGR', 'STUCK']);
    const salesScore = await AttritionScore.findOne({ employeeId: salesEmp._id }).lean();
    expect((await api(tMgr).get(`/scores/${salesScore._id}`)).status).toBe(403);
    expect((await api(tMgr).get(`/scores/${salesScore._id}/insight`)).status).toBe(403);
    const calc = await api(tMgr).post('/calculate');
    expect(calc.body.data.evaluatedCount).toBe(3);
    const depts = await api(tMgr).get('/departments');
    expect(depts.body.data.map((d) => d.departmentName)).toEqual(['Engineering']);
  });

  it('profile accepts score or employee id and includes factors, history, model', async () => {
    const byEmp = await api(tHR).get(`/scores/${stuck._id}`);
    expect(byEmp.status).toBe(200);
    expect(byEmp.body.data.factors).toHaveLength(8);
    expect(byEmp.body.data.history.length).toBeGreaterThanOrEqual(1);
    expect(byEmp.body.data.model.weights.attendance).toBe(20);
  });

  it('summary and trends', async () => {
    const s = await api(tHR).get('/summary');
    expect(s.status).toBe(200);
    expect(s.body.data.distribution.Leaving).toBe(1);
    expect(s.body.data.drivers.length).toBeGreaterThan(0);
    expect(s.body.data.trend.length).toBeGreaterThanOrEqual(1);
    const t = await api(tHR).get(`/trends?employeeId=${stuck._id}`);
    expect(t.body.data[0].avgRisk).toBeGreaterThan(0);
  });

  it('retention actions: create, assign, overdue, complete, reminders once a day', async () => {
    const score = await AttritionScore.findOne({ employeeId: stuck._id }).lean();
    const bad = await api(tHR).post(`/scores/${score._id}/actions`, { type: 'Compensation Review', note: 'x', ownerId: String(emp._id) });
    expect(bad.status).toBe(400);
    const badOwner = await api(tHR).post(`/scores/${score._id}/actions`, { type: 'Compensation Review', note: 'Benchmark salary', ownerId: String(emp._id) });
    expect(badOwner.status).toBe(400); // owner has no attrition access
    const created = await api(tHR).post(`/scores/${score._id}/actions`, {
      type: 'Compensation Review',
      note: '<script>alert(1)</script>Benchmark salary',
      ownerId: String(mgr._id),
      dueDate: new Date(Date.now() - DAY).toISOString()
    });
    expect(created.status).toBe(201);
    expect(created.body.data.note).toBe('Benchmark salary');
    expect(created.body.data.riskAtCreation).toBe(score.riskScore);

    const overdue = await api(tMgr).get('/actions?overdue=true');
    expect(overdue.body.data).toHaveLength(1);
    expect(overdue.body.data[0]).toMatchObject({ overdue: true, ownerName: 'MGR' });
    expect(overdue.body.meta).toMatchObject({ total: 1, page: 1, counts: { open: 1, overdue: 1, done: 0 } });

    expect((await sendActionReminders()).reminded).toBe(1);
    expect((await sendActionReminders()).reminded).toBe(0);

    const done = await api(tMgr).patch(`/actions/${created.body.data._id}`, { status: 'done', outcome: 'Raise approved' });
    expect(done.status).toBe(200); // Department Manager holds attrition.manage (team) and STUCK is in their team
    expect(done.body.data).toMatchObject({ status: 'done', outcome: 'Raise approved' });
    expect(done.body.data.completedAt).toBeTruthy();
    const after = await api(tHR).get('/actions?status=done&limit=1&page=1');
    expect(after.body.meta.counts).toMatchObject({ open: 0, done: 1, done30: 1, riskDropSample: 1 });
  });

  it('AI insight: LLM output is cached by input, no PII in the prompt, rules fallback on failure', async () => {
    const score = await AttritionScore.findOne({ employeeId: stuck._id }).lean();
    const savedKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.AI_PROVIDER = 'gemini';
    const bodies = [];
    const llm = {
      summary: 'Risk is driven by attendance and pay.',
      drivers: [{ factor: 'Attendance', explanation: 'Absences rose.' }],
      retentionPlan: [{ action: 'Check in', type: 'One-on-One Wellness Check', why: 'Absences', owner: 'manager', timeline: '2 weeks' }],
      talkingPoints: ['How are things?']
    };
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      bodies.push(opts.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(llm) } }] }), { status: 200 });
    }));
    const first = await api(tHR).get(`/scores/${score._id}/insight`);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ provider: 'Gemini', summary: llm.summary });
    expect(bodies[0]).not.toMatch(/STUCK@att\.pk|"STUCK"/);
    await api(tHR).get(`/scores/${score._id}/insight`);
    expect(bodies).toHaveLength(1); // cached

    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })));
    const regen = await api(tHR).post(`/scores/${score._id}/insight`);
    expect(regen.body.data.provider).toBe('Rules');
    expect(regen.body.data.retentionPlan.length).toBeGreaterThan(0);
    delete process.env.AI_PROVIDER;
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
    vi.unstubAllGlobals();
  });

  it('model settings: validated, versioned, all-scope only', async () => {
    const weights = { ...DEFAULT_MODEL.weights, attendance: 30 };
    expect((await api(tHR).put('/model', { weights, thresholds: { high: 60, medium: 35 } })).status).toBe(400);
    weights.compensation = 8;
    expect((await api(tHR).put('/model', { weights, thresholds: { high: 30, medium: 35 } })).status).toBe(400);
    const ok = await api(tHR).put('/model', { weights, thresholds: { high: 65, medium: 40 } });
    expect(ok.status).toBe(200);
    expect(ok.body.data.version).toBe(2);
    expect((await api(tMgr).get('/model')).status).toBe(403);
    await api(tHR).post('/calculate');
    expect((await AttritionScore.findOne({ employeeId: stuck._id }).lean()).modelVersion).toBe(2);
  });

  it('legacy notes migrate to retention actions once, and the legacy API does not double them', async () => {
    const score = await AttritionScore.findOne({ employeeId: salesEmp._id });
    const past = new Date(Date.now() - 10 * DAY);
    await AttritionScore.collection.updateOne(
      { _id: score._id },
      { $set: { notes: [{ _id: new mongoose.Types.ObjectId(), note: 'Old coffee chat', actionTaken: 'Compensation Review', authorId: hr._id, authorName: 'HR', followUpDate: past, createdAt: past }] } }
    );
    expect((await migrateAttritionNotes({ dryRun: true })).notes).toBe(1);
    expect(await RetentionAction.countDocuments({ source: 'legacy_note' })).toBe(0);
    expect((await migrateAttritionNotes()).notes).toBe(1);
    expect((await migrateAttritionNotes()).notes).toBe(0);
    const migrated = await RetentionAction.find({ source: 'legacy_note' }).lean();
    expect(migrated).toHaveLength(1);
    expect(migrated[0]).toMatchObject({ type: 'Compensation Review', status: 'done', note: 'Old coffee chat' });
    const legacy = await api(tHR).get(`/${score._id}/notes`);
    expect(legacy.body.data.filter((n) => n.note === 'Old coffee chat')).toHaveLength(1);
  });

  it('backtest: compares readings before exit with stayers', async () => {
    // A leaver who had a High reading 60 days before resigning, and stayers with Low readings
    const exited = await Employee.create({ employeeCode: 'EXITED', name: 'EXITED', email: 'ex@att.pk', departmentId: sales._id, status: 'Resigned' });
    await AttritionSnapshot.create({ employeeId: exited._id, riskScore: 72, riskLevel: 'High', day: new Date(Date.now() - 100 * DAY) });
    await Resignation.create({
      employeeId: exited._id,
      submissionDate: new Date(Date.now() - 40 * DAY),
      intendedLastWorkingDay: new Date(Date.now() - 10 * DAY),
      reason: 'relocation',
      status: 'accepted'
    });
    await AttritionSnapshot.create({ employeeId: fresh._id, riskScore: 20, riskLevel: 'Low', day: new Date(Date.now() - 120 * DAY) });
    const res = await api(tHR).get('/backtest');
    expect(res.status).toBe(200);
    expect(res.body.data.sample.leavers).toBe(1);
    expect(res.body.data.strict).toMatchObject({ tp: 1, fn: 0 });
    expect(res.body.data.enoughData).toBe(false);
    expect((await api(tMgr).get('/backtest')).status).toBe(403);
  });
});
