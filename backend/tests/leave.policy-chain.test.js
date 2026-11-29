import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Setting } from '../src/models/setting.model.js';
import { Employee } from '../src/models/employee.model.js';
import { Leave } from '../src/models/leave.model.js';
import { SettingService } from '../src/modules/settings/setting.service.js';
import { buildApprovalChain, getPendingApprovals } from '../src/modules/leaves/leave.service.js';

const oid = () => new mongoose.Types.ObjectId();

describe('Leave approval chain follows Settings > Leave Policy', () => {
  const mgrE = oid(), mgrU = oid(), empE = oid(), empU = oid(), otherMgrU = oid();
  const hrUser = { _id: oid(), roles: [{ name: 'HR Manager' }] };
  const manager = { _id: mgrU, roles: [{ name: 'Department Manager' }] };
  const otherManager = { _id: otherMgrU, roles: [{ name: 'Department Manager' }] };

  const setChain = async (approvalChains) => {
    await Setting.collection.deleteMany({ key: 'leavePolicy' });
    await Setting.collection.insertOne({ key: 'leavePolicy', value: { approvalChainLevels: 2, ...(approvalChains && { approvalChains }) } });
    SettingService.clearCache();
  };
  const chainOf = (c) => c.map((s) => `${s.approverRole}${String(s.approverId) === String(mgrU) ? '(own manager)' : s.approverId ? '(other)' : ''}`);
  const insertLeave = (approvalChain) =>
    Leave.collection.insertOne({ _id: oid(), employeeId: empE, status: 'pending', days: 3, approvalChain, createdAt: new Date() });

  beforeAll(async () => {
    const uri = env.MONGO_URI.replace('hrm_development', 'hrm_test_leave_chain');
    if (!uri.includes('hrm_test')) throw new Error('Refusing to run: not a hrm_test database');
    await mongoose.connect(uri);
  });
  afterAll(async () => {
    SettingService.clearCache();
    await mongoose.disconnect();
  });
  beforeEach(async () => {
    await Promise.all([Setting, Employee, Leave].map((m) => m.collection.deleteMany({})));
    await Employee.collection.insertMany([
      { _id: mgrE, userId: mgrU, name: 'Mgr', employeeCode: 'M', isDeleted: false },
      { _id: empE, userId: empU, name: 'Emp', employeeCode: 'E', managerId: mgrE, isDeleted: false }
    ]);
  });

  it('uses the configured order and thresholds, and gives the Department Manager tier to the own manager at any position', async () => {
    await setChain([
      { tier: 1, role: 'HR Manager', minDaysThreshold: 0 },
      { tier: 2, role: 'Department Manager', minDaysThreshold: 0 },
      { tier: 3, role: 'Super Admin', minDaysThreshold: 5 }
    ]);
    const emp = await Employee.findById(empE).lean();
    expect(chainOf(await buildApprovalChain(emp, 3))).toEqual(['HR Manager', 'Department Manager(own manager)']);
    expect(chainOf(await buildApprovalChain(emp, 7))).toEqual(['HR Manager', 'Department Manager(own manager)', 'Super Admin']);
  });

  it('falls back to the default chain the settings screen shows when none is saved', async () => {
    await setChain(undefined);
    const emp = await Employee.findById(empE).lean();
    expect(chainOf(await buildApprovalChain(emp, 7))).toEqual(['Department Manager(own manager)', 'HR Manager', 'Super Admin']);
    expect(chainOf(await buildApprovalChain(emp, 2))).toEqual(['Department Manager(own manager)', 'HR Manager']);
  });

  it('HR sees a leave only when its current step is HR, even at tier 3', async () => {
    const waiting = await insertLeave([
      { step: 1, approverRole: 'Department Manager', approverId: mgrU, status: 'approved' },
      { step: 2, approverRole: 'Super Admin', approverId: null, status: 'approved' },
      { step: 3, approverRole: 'HR Manager', approverId: null, status: 'pending' }
    ]);
    await insertLeave([
      { step: 1, approverRole: 'Department Manager', approverId: mgrU, status: 'pending' },
      { step: 2, approverRole: 'HR Manager', approverId: null, status: 'pending' }
    ]);
    const { items } = await getPendingApprovals(hrUser, { status: 'pending' });
    expect(items.map((l) => String(l._id))).toEqual([String(waiting.insertedId)]);
  });

  it('a manager sees a leave only on their turn, and never another manager\'s report', async () => {
    const hrFirst = await insertLeave([
      { step: 1, approverRole: 'HR Manager', approverId: null, status: 'pending' },
      { step: 2, approverRole: 'Department Manager', approverId: mgrU, status: 'pending' }
    ]);
    expect((await getPendingApprovals(manager, { status: 'pending' })).items).toHaveLength(0);

    await Leave.collection.updateOne({ _id: hrFirst.insertedId }, { $set: { 'approvalChain.0.status': 'approved' } });
    expect((await getPendingApprovals(manager, { status: 'pending' })).items).toHaveLength(1);
    expect((await getPendingApprovals(otherManager, { status: 'pending' })).items).toHaveLength(0);
  });
});
