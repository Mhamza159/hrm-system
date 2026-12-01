import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Department } from '../src/models/department.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { decideOvertime, reviewFlaggedPunch } from '../src/modules/attendance/attendance.service.js';

describe('Team Attendance → Overtime approval', () => {
  const p = {};
  let n = 0;

  const person = async (name, roleName, departmentId) => {
    n += 1;
    const user = await User.create({ email: `ot${n}@overtime.test`, passwordHash: 'x' });
    const emp = await Employee.create({
      employeeCode: `OT-${n}`, name, email: `ot${n}@overtime.test`, phone: '03001234567',
      joiningDate: new Date('2024-01-01'), status: 'Active', departmentId, userId: user._id
    });
    user.employeeId = emp._id;
    await user.save();
    // Same shape authenticate() produces: populated roles carrying their permissions (seeded scopes)
    const scope = { 'Department Manager': 'team', Employee: 'own' }[roleName];
    const permissions = scope ? [{ action: 'attendance.approve', subject: 'Attendance', scope }] : [];
    return { emp, actor: { _id: user._id, email: user.email, roles: [{ name: roleName, permissions }], employeeId: emp._id } };
  };

  const otRecord = async (emp, minutes = 90, dayOffset = 0) => {
    const date = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1 + dayOffset));
    const { insertedId } = await Attendance.collection.insertOne({
      employeeId: emp._id, date, status: 'present', overtimeMinutes: minutes, overtimeApproved: false, auditLogs: [], isDeleted: false
    });
    return insertedId;
  };

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_overtime_audit'));
    const eng = await Department.create({ name: 'Engineering', code: 'ENG' });
    const ops = await Department.create({ name: 'Operations', code: 'OPS' });
    p.sa = await person('Owner', 'Super Admin', null);
    p.manager = await person('Eng Manager', 'Department Manager', eng._id);
    p.dev = await person('Developer', 'Employee', eng._id);
    p.opsStaff = await person('Ops Staff', 'Employee', ops._id);
    p.noDeptManager = await person('Floating Manager', 'Department Manager', null);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('a manager approves overtime in their department, which payroll then counts', async () => {
    const id = await otRecord(p.dev.emp, 120, 0);
    await decideOvertime({ attendanceId: id, user: p.manager.actor, approved: true });
    const saved = await Attendance.findById(id).lean();
    expect(saved.overtimeApproved).toBe(true);
    expect(saved.auditLogs.at(-1).newValues).toEqual({ overtimeApproved: true });
  });

  it('nobody approves their own overtime, except the Super Admin', async () => {
    const own = await otRecord(p.manager.emp, 60, 1);
    await expect(decideOvertime({ attendanceId: own, user: p.manager.actor, approved: true })).rejects.toThrow(/your own overtime/);

    const saOwn = await otRecord(p.sa.emp, 60, 2);
    await decideOvertime({ attendanceId: saOwn, user: p.sa.actor, approved: true });
    expect((await Attendance.findById(saOwn).lean()).overtimeApproved).toBe(true);
  });

  it('department boundary holds, including for a manager with no department', async () => {
    const other = await otRecord(p.opsStaff.emp, 60, 3);
    await expect(decideOvertime({ attendanceId: other, user: p.manager.actor, approved: true })).rejects.toThrow(/outside your department/);
    await expect(decideOvertime({ attendanceId: other, user: p.noDeptManager.actor, approved: true })).rejects.toThrow(/outside your department/);
  });

  it('there must be overtime to approve', async () => {
    const none = await otRecord(p.dev.emp, 0, 4);
    await expect(decideOvertime({ attendanceId: none, user: p.manager.actor, approved: true })).rejects.toThrow(/no overtime/);
  });

  it('flagged punch: rejecting removes the day’s overtime, and a decision cannot be re-reviewed', async () => {
    const date = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 9));
    const { insertedId } = await Attendance.collection.insertOne({
      employeeId: p.dev.emp._id, date, status: 'present', overtimeMinutes: 120, overtimeApproved: true,
      isFlagged: true, flagResolved: false, auditLogs: [], isDeleted: false
    });
    await reviewFlaggedPunch(insertedId, { decision: 'rejected', comments: 'Outside office' }, p.sa.actor);
    const rejected = await Attendance.findById(insertedId).lean();
    expect(rejected).toMatchObject({ status: 'absent', overtimeMinutes: 0, overtimeApproved: false, flagResolved: true });
    await expect(reviewFlaggedPunch(insertedId, { decision: 'approved', comments: 'Changed my mind' }, p.sa.actor)).rejects.toThrow(/already been reviewed/);
  });

  it('an approval lapses when the overtime minutes change afterwards (e.g. punch correction)', async () => {
    const id = await otRecord(p.dev.emp, 60, 5);
    await decideOvertime({ attendanceId: id, user: p.manager.actor, approved: true });
    const att = await Attendance.findById(id);
    att.overtimeMinutes = 240; // corrected checkout → more overtime than was reviewed
    await att.save();
    expect((await Attendance.findById(id).lean()).overtimeApproved).toBe(false);
  });
});
