/**
 * Leave approvals across every tier: a later tier can see (view-only) but never act until the
 * earlier step is approved; unassigned manager steps belong to the department head (or HR).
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
import { Leave } from '../src/models/leave.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';

const sign = (u) => jwt.sign({ userId: u._id.toString(), email: u.email }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });

describe('Leave approval tiers', () => {
  const t = {};
  let leaveType;

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_leave_tiers'));
    await seedRolesAndAdmin();
    const roleId = async (name) => (await Role.findOne({ name }))._id;
    const saUser = await User.findOne({ roles: await roleId('Super Admin') });
    t.sa = { user: saUser, token: sign(saUser) };
    leaveType = await LeaveType.create({ name: 'Annual Leave', code: 'ANNUAL', daysPerYear: 14 });

    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    t.engId = eng._id;

    let n = 0;
    const person = async (name, roleName, extra = {}) => {
      n += 1;
      const user = await User.create({ email: `lt${n}@tiers.test`, passwordHash: 'x', roles: [await roleId(roleName)] });
      const emp = await Employee.create({
        employeeCode: `LT-${n}`, name, email: `lt${n}@tiers.test`, phone: '03001234567', joiningDate: new Date('2025-01-01'),
        status: 'Active', userId: user._id, departmentId: eng._id, ...extra
      });
      user.employeeId = emp._id;
      await user.save();
      return { user, emp, token: sign(user) };
    };

    t.manager = await person('Line Manager', 'Department Manager');
    t.otherManager = await person('Ops Manager', 'Department Manager', { departmentId: ops._id });
    t.head = await person('Eng Head', 'Department Manager');
    t.hr = await person('HR Officer', 'HR Manager');
    t.dev = await person('Developer', 'Employee', { managerId: t.manager.emp._id });
    t.orphan = await person('No Manager Dev', 'Employee'); // no line manager on file
    await Department.updateOne({ _id: eng._id }, { headId: t.head.user._id });
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  const makeLeave = async (emp, chain, days = 6) => {
    await LeaveBalance.updateOne(
      { employeeId: emp._id, year: 2026 },
      { $setOnInsert: { employeeId: emp._id, year: 2026, balances: [{ leaveTypeId: leaveType._id, allocatedDays: 14, usedDays: 0, pendingDays: days }] } },
      { upsert: true }
    );
    const { insertedId } = await Leave.collection.insertOne({
      employeeId: emp._id, leaveTypeId: leaveType._id, startDate: new Date(Date.UTC(2026, 11, 14)), endDate: new Date(Date.UTC(2026, 11, 19)),
      days, halfDay: 'none', status: 'pending', reason: 'Family wedding\n\nWill be reachable on phone.',
      approvalChain: chain.map((c, i) => ({ step: i + 1, status: 'pending', ...c })), createdAt: new Date()
    });
    return insertedId.toString();
  };
  const queue = (who, status = 'pending') =>
    request(app).get(`/api/v1/leaves/approvals?status=${status}&limit=50`).set('Authorization', `Bearer ${who.token}`);
  const row = async (who, id, status) => (await queue(who, status)).body.data.find((l) => l._id === id);
  const decide = (who, id, action = 'approve') =>
    request(app).patch(`/api/v1/leaves/${id}/decide`).set('Authorization', `Bearer ${who.token}`).send({ action, reason: 'Reviewed and fine' });

  it('three tiers in order: Manager → HR → Super Admin; nobody skips ahead', async () => {
    const id = await makeLeave(t.dev.emp, [
      { approverRole: 'Department Manager', approverId: t.manager.user._id },
      { approverRole: 'HR Manager', approverId: null },
      { approverRole: 'Super Admin', approverId: null }
    ]);

    // Step 1 pending: only the line manager can act; HR sees it view-only (not in their queue)
    expect((await row(t.manager, id)).canDecide).toBe(true);
    expect(await row(t.hr, id)).toBeUndefined();
    const hrView = await row(t.hr, id, 'all');
    expect(hrView).toMatchObject({ canDecide: false, currentStep: { step: 1, approverRole: 'Department Manager' } });
    expect((await decide(t.hr, id)).status).toBe(403);
    expect((await decide(t.otherManager, id)).status).toBe(403);
    expect(await row(t.otherManager, id)).toBeUndefined();

    expect((await decide(t.manager, id)).status).toBe(200);
    expect((await Leave.findById(id).lean()).status).toBe('pending');

    // Step 2: HR's turn; the manager is done and cannot act again
    expect((await row(t.hr, id)).canDecide).toBe(true);
    expect(await row(t.manager, id)).toBeUndefined();
    expect((await decide(t.manager, id)).status).toBe(403);
    expect((await decide(t.hr, id)).status).toBe(200);

    // Step 3: Super Admin only
    expect((await decide(t.hr, id)).status).toBe(403);
    expect((await row(t.sa, id)).canDecide).toBe(true);
    expect((await decide(t.sa, id)).status).toBe(200);
    const done = await Leave.findById(id).lean();
    expect(done.status).toBe('approved');
    expect(done.approvalChain.map((s) => s.status)).toEqual(['approved', 'approved', 'approved']);
  });

  it('an unassigned manager step belongs to the department head (or HR), not to any manager', async () => {
    const id = await makeLeave(t.orphan.emp, [{ approverRole: 'Department Manager', approverId: null }, { approverRole: 'HR Manager', approverId: null }], 2);
    expect(await row(t.otherManager, id)).toBeUndefined();
    expect((await decide(t.otherManager, id)).status).toBe(403);
    expect(await row(t.manager, id)).toBeUndefined(); // a manager in the same department, but not its head
    expect((await row(t.head, id)).canDecide).toBe(true);
    expect((await decide(t.head, id)).status).toBe(200);
    expect((await row(t.hr, id)).canDecide).toBe(true);
  });

  it('a rejection at step 1 ends the chain; later tiers have nothing to act on', async () => {
    const id = await makeLeave(t.dev.emp, [{ approverRole: 'Department Manager', approverId: t.manager.user._id }, { approverRole: 'HR Manager', approverId: null }], 2);
    expect((await decide(t.manager, id, 'reject')).status).toBe(200);
    expect((await Leave.findById(id).lean()).status).toBe('rejected');
    expect((await decide(t.hr, id)).status).toBe(400);
    expect((await row(t.hr, id, 'all')).canDecide).toBe(false);
  });

  it('the review (audit) shows the full chain with step-1 remarks and the right canDecide; outsiders get 403', async () => {
    const id = await makeLeave(t.dev.emp, [{ approverRole: 'Department Manager', approverId: t.manager.user._id }, { approverRole: 'HR Manager', approverId: null }], 2);
    const audit = (who) => request(app).get(`/api/v1/leaves/${id}/audit`).set('Authorization', `Bearer ${who.token}`);

    // Step 1 pending: HR can open it but not decide
    let res = await audit(t.hr);
    expect(res.status).toBe(200);
    expect(res.body.data.canDecide).toBe(false);
    expect(res.body.data.leave.employeeId.bankDetails).toBeUndefined(); // no sensitive employee fields

    expect((await decide(t.manager, id)).status).toBe(200);

    // Step 2: HR decides, and sees who approved step 1 and their remarks
    res = await audit(t.hr);
    expect(res.body.data.canDecide).toBe(true);
    const step1 = res.body.data.leave.approvalChain.find((s) => s.step === 1);
    expect(step1).toMatchObject({ status: 'approved', decisionReason: 'Reviewed and fine' });
    expect(step1.approverId.name).toBe('Line Manager');
    expect((await audit(t.manager)).body.data.canDecide).toBe(false);

    // A manager from another department has no business opening it
    expect((await audit(t.otherManager)).status).toBe(403);
  });
});
