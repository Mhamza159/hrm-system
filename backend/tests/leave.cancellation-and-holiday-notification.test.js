/**
 * @file leave.cancellation-and-holiday-notification.test.js
 * @description Integration Tests for Approved Leave Cancellation Notifications, Real-Time Socket Broadcast,
 *              Public Holiday Broadcast, and Holiday Archive RBAC Scoping (Spec 34 / Rows 6.8 & 6.11).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { User } from '../src/models/user.model.js';
import { Role } from '../src/models/role.model.js';
import { Employee } from '../src/models/employee.model.js';
import { LeaveType } from '../src/models/leaveType.model.js';
import { LeaveBalance } from '../src/models/leaveBalance.model.js';
import { Leave } from '../src/models/leave.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { Holiday } from '../src/models/holiday.model.js';
import * as leaveService from '../src/modules/leaves/leave.service.js';
import * as notifyService from '../src/services/notify.service.js';
import * as socketService from '../src/services/socket.service.js';

describe('Spec 34 — Leave Cancellation & Holiday Notification System Integration', () => {
  let employeeUser, managerUser, superAdminUser;
  let employeeEmp, managerEmp;
  let annualType;
  const currentYear = new Date().getUTCFullYear();

  let notifySpy;
  let broadcastSpy;

  beforeAll(async () => {
    const testDbUri = env.MONGO_URI.replace('hrm_development', 'hrm_test_spec34_leave_holiday');
    await mongoose.connect(testDbUri);

    await User.deleteMany({});
    await Role.deleteMany({});
    await Employee.deleteMany({});
    await LeaveType.deleteMany({});
    await LeaveBalance.deleteMany({});
    await Leave.deleteMany({});
    await Attendance.deleteMany({});
    await Holiday.deleteMany({});

    // Roles
    const employeeRole = await Role.create({
      name: 'Employee',
      description: 'Standard staff',
      isSystem: false,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'own' },
        { action: 'leave.apply', subject: 'Leave', scope: 'own' }
      ]
    });

    const hrRole = await Role.create({
      name: 'HR Manager',
      description: 'HR Manager',
      isSystem: false,
      permissions: [
        { action: 'leave.view', subject: 'Leave', scope: 'all' },
        { action: 'leave.settings', subject: 'Leave', scope: 'all' },
        { action: 'leave.approve', subject: 'Leave', scope: 'all' }
      ]
    });

    const superAdminRole = await Role.create({
      name: 'Super Admin',
      description: 'Super Administrator',
      isSystem: true,
      permissions: [{ action: 'manage', subject: 'all', scope: 'all' }]
    });

    // Manager Employee
    managerEmp = await Employee.create({
      name: 'Manager Leader',
      firstName: 'Manager',
      lastName: 'Leader',
      employeeCode: 'EMP-MGR-01',
      workEmail: 'manager.leader@example.com',
      joiningDate: new Date('2024-01-01'),
      status: 'Active'
    });

    // Staff Employee who reports to Manager
    employeeEmp = await Employee.create({
      name: 'Jane Applicant',
      firstName: 'Jane',
      lastName: 'Applicant',
      employeeCode: 'EMP-JANE-01',
      workEmail: 'jane.applicant@example.com',
      joiningDate: new Date('2025-01-01'),
      managerId: managerEmp._id,
      status: 'Active'
    });

    // Users
    managerUser = await User.create({
      email: 'manager.leader@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      employeeId: managerEmp._id,
      roles: [employeeRole._id],
      isActive: true
    });

    managerEmp.userId = managerUser._id;
    await managerEmp.save();

    employeeUser = await User.create({
      email: 'jane.applicant@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      employeeId: employeeEmp._id,
      roles: [employeeRole._id],
      isActive: true
    });

    await User.create({
      email: 'hr.spec34@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      roles: [hrRole._id],
      isActive: true
    });

    superAdminUser = await User.create({
      email: 'superadmin.spec34@example.com',
      passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890',
      roles: [superAdminRole._id],
      isActive: true
    });

    annualType = await LeaveType.create({
      name: 'Annual Quota',
      code: 'ANNUAL',
      daysPerYear: 20,
      isPaid: true,
      isActive: true
    });

    await leaveService.initializeEmployeeLeaveBalances(employeeEmp._id, currentYear);

    // Setup spies
    notifySpy = vi.spyOn(notifyService, 'notify').mockResolvedValue({ success: true, count: 1 });
    broadcastSpy = vi.spyOn(socketService, 'broadcastCacheInvalidation').mockReturnValue(true);
  }, 30000);

  afterAll(async () => {
    notifySpy?.mockRestore();
    broadcastSpy?.mockRestore();
    await mongoose.connection.close();
  }, 30000);

  it('1. cancelLeave on approved leave restores balance, removes attendance, dispatches notifications, and invalidates socket cache', async () => {
    notifySpy.mockClear();
    broadcastSpy.mockClear();

    // Setup an approved leave in the future
    const startDate = new Date(Date.UTC(currentYear, 11, 20, 0, 0, 0));
    const endDate = new Date(Date.UTC(currentYear, 11, 22, 0, 0, 0));
    const leaveDays = 3;

    // Deduct 3 used days in balance
    await LeaveBalance.updateOne(
      { employeeId: employeeEmp._id, year: currentYear, 'balances.leaveTypeId': annualType._id },
      { $inc: { 'balances.$.usedDays': leaveDays } }
    );

    // Create linked attendance records
    await Attendance.create({
      employeeId: employeeEmp._id,
      date: startDate,
      status: 'on_leave'
    });

    const leave = await Leave.create({
      employeeId: employeeEmp._id,
      leaveTypeId: annualType._id,
      startDate,
      endDate,
      days: leaveDays,
      reason: 'Holiday vacation',
      status: 'approved'
    });

    // Execute cancellation
    const cancelled = await leaveService.cancelLeave(
      leave._id,
      'Trip cancelled due to change in family schedule',
      employeeUser
    );

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancellationReason).toContain('change in family schedule');

    // Verify balance was credited back
    const balanceDoc = await LeaveBalance.findOne({
      employeeId: employeeEmp._id,
      year: currentYear
    });
    const item = balanceDoc.balances.find((b) => b.leaveTypeId.toString() === annualType._id.toString());
    expect(item.usedDays).toBe(0);

    // Verify linked attendance record was deleted
    const remainingAtt = await Attendance.find({
      employeeId: employeeEmp._id,
      date: startDate
    });
    expect(remainingAtt.length).toBe(0);

    // Verify notifications were dispatched to manager and HR approvers
    expect(notifySpy).toHaveBeenCalled();
    const notifyCalls = notifySpy.mock.calls;
    // At least one call to manager or HR approvers
    const managerNotified = notifyCalls.some(([recipients, payload]) => {
      const recs = Array.isArray(recipients) ? recipients.map(String) : [String(recipients)];
      return recs.includes(String(managerUser._id)) && payload.type === 'leave';
    });
    expect(managerNotified).toBe(true);

    // Verify real-time socket cache invalidation was dispatched
    expect(broadcastSpy).toHaveBeenCalledWith(
      ['Leave', 'LeaveBalance', 'Attendance'],
      { company: true }
    );
  }, 30000);

  it('2. createHoliday dispatches in-app notification to all active staff and invalidates Holiday cache', async () => {
    notifySpy.mockClear();
    broadcastSpy.mockClear();

    const holidayData = {
      name: 'Iqbal Day Special',
      date: new Date(Date.UTC(currentYear, 10, 9, 0, 0, 0)),
      type: 'gazetted',
      isLunar: false,
      description: 'National public holiday commemorating Allama Iqbal'
    };

    const createdHoliday = await leaveService.createHoliday(holidayData, superAdminUser);
    expect(createdHoliday._id).toBeDefined();
    expect(createdHoliday.name).toBe('Iqbal Day Special');

    // Verify notification was sent to all active users
    expect(notifySpy).toHaveBeenCalled();
    const holidayCall = notifySpy.mock.calls.find(([, p]) => p?.type === 'holiday');
    expect(holidayCall).toBeDefined();
    const [recipients, payload] = holidayCall;
    const recList = recipients.map(String);

    expect(recList).toContain(String(employeeUser._id));
    expect(recList).toContain(String(managerUser._id));
    expect(payload.type).toBe('holiday');
    expect(payload.title).toContain('Iqbal Day Special');

    // Verify socket broadcast
    expect(broadcastSpy).toHaveBeenCalledWith(['Holiday'], { company: true });
  }, 30000);

  it('3. getHolidays enforces isActive: true by default for standard employees and blocks archived records', async () => {
    // Create an active holiday and an archived holiday
    const activeHol = await Holiday.create({
      name: 'Active Spring Holiday',
      date: new Date(Date.UTC(currentYear, 2, 23, 0, 0, 0)),
      type: 'gazetted',
      isActive: true,
      year: currentYear
    });

    const archivedHol = await Holiday.create({
      name: 'Obsolete Archived Holiday',
      date: new Date(Date.UTC(currentYear, 7, 14, 0, 0, 0)),
      type: 'optional',
      isActive: false,
      year: currentYear
    });

    // 1. Regular employee querying all holidays
    const employeeResults = await leaveService.getHolidays({ year: currentYear }, employeeUser);
    const employeeHolIds = employeeResults.map((h) => h._id.toString());
    expect(employeeHolIds).toContain(activeHol._id.toString());
    expect(employeeHolIds).not.toContain(archivedHol._id.toString());

    // 2. Regular employee attempting to query isActive=false directly
    const forcedArchiveQuery = await leaveService.getHolidays(
      { year: currentYear, isActive: 'false' },
      employeeUser
    );
    // Should still enforce query.isActive = true because employee lacks leave.settings permission
    const forcedIds = forcedArchiveQuery.map((h) => h._id.toString());
    expect(forcedIds).not.toContain(archivedHol._id.toString());

    // 3. Super Admin querying isActive=false can see archived holiday
    const adminPopulate = await User.findById(superAdminUser._id).populate('roles');
    const adminArchiveResults = await leaveService.getHolidays(
      { year: currentYear, isActive: 'false' },
      adminPopulate
    );
    const adminIds = adminArchiveResults.map((h) => h._id.toString());
    expect(adminIds).toContain(archivedHol._id.toString());
  }, 30000);
});
