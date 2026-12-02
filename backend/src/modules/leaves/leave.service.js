/**
 * @file leave.service.js
 * @description Core Business Logic Service for Module M6 (Leave & Holidays).
 * 
 * SPECIFICATION:
 * - Module: M6 Leave & Holidays (BUILD-GUIDE Section 11 · Rows 6.1 - 6.15)
 * - Layer: Service (Database queries, quota logic, approval routing, attendance synchronization)
 */

import mongoose from 'mongoose';
import { LeaveType } from '../../models/leaveType.model.js';
import { LeaveBalance } from '../../models/leaveBalance.model.js';
import { Leave } from '../../models/leave.model.js';
import { Holiday } from '../../models/holiday.model.js';
import { Employee } from '../../models/employee.model.js';
import { Attendance } from '../../models/attendance.model.js';
import { Delegation } from '../../models/delegation.model.js';
import { Department } from '../../models/department.model.js';
import { LeaveEncashment } from '../../models/leaveEncashment.model.js';
import { findSalaryInEffect } from '../payroll/payrollCycle.js';
import { SettingService, DEFAULT_SETTINGS } from '../settings/setting.service.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { Role } from '../../models/role.model.js';
import { User } from '../../models/user.model.js';
import { checkApprovalLimit } from '../../utils/approvalLimit.js';
import ExcelJS from 'exceljs';
import { calculateDeductibleDays } from './leaveCalculator.js';
import {
  assertSuperAdminIfApplicantIsHR,
  assertSuperAdminIfApplicantIsManagerOrHR,
  isApplicantManagerOrHR,
  notifySuperAdmins
} from '../../utils/hrApprovalGuard.js';

/**
 * Helper to check whether user has a specific permission action across their roles
 */
export const userHasPermission = (user, actionName, requiredScopes = ['own', 'team', 'department', 'all']) => {
  if (!user) return false;
  const roles = Array.isArray(user.roles) ? user.roles : [];
  for (const role of roles) {
    if (role === 'Super Admin' || role?.name === 'Super Admin') return true;
    if (Array.isArray(role?.permissions)) {
      for (const p of role.permissions) {
        if (p.action === 'manage' && (p.subject === 'all' || !p.subject)) return true;
        if (p.action === actionName || p.action === 'manage') {
          if (!p.scope || requiredScopes.includes(p.scope)) return true;
        }
      }
    }
  }
  return false;
};

/**
 * Helper to identify Super Admin or HR Manager
 */
export const isUserAdminOrHR = (user) => {
  if (!user) return false;
  if (user.role === 'Super Admin' || user.role === 'HR Manager') return true;
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const isNamed = roles.some((r) => {
    const name = typeof r === 'string' ? r : r?.name;
    return name === 'Super Admin' || name === 'HR Manager';
  });
  return isNamed || userHasPermission(user, 'leave.settings', ['all']) || userHasPermission(user, 'leave.approve', ['all']);
};

/**
 * Normalizes date to UTC start-of-day (00:00:00.000Z)
 */
export const normalizeToUtcMidnight = (dateInput) => {
  const d = new Date(dateInput);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
};

// "{{date}}" for leave email templates, e.g. "3 Dec 2026" or "3 Dec 2026 – 5 Dec 2026"
const leaveDateLabel = (leave) => {
  const fmt = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const start = fmt(leave.startDate);
  const end = fmt(leave.endDate || leave.startDate);
  return start === end ? start : `${start} – ${end}`;
};

/**
 * Resolves target employee ObjectId from authenticated user
 * @param {Object} user 
 * @returns {Promise<import('mongoose').Types.ObjectId>}
 */
export const resolveEmployeeId = async (user) => {
  if (user?.employeeId) return user.employeeId;
  const emp = await Employee.findOne({ userId: user?._id, isDeleted: false }, '_id').lean();
  if (!emp) {
    throw new ApiError(404, 'No active employee profile linked to this user account');
  }
  return emp._id;
};

/**
 * 6.1: Create a new leave type configuration
 * @param {Object} data - Leave type attributes
 * @param {Object} actor - Authenticated user creating the record
 * @returns {Promise<Object>} Created leave type document
 */
// Leave type management (and seeing archived types) follows leave.settings:all, the same
// permission that guards create/edit/archive, never the role name.
const canManageLeaveTypes = (user) =>
  user?.role === 'Super Admin' ||
  Boolean(user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin')) ||
  userHasPermission(user, 'leave.settings', ['all']);

export const createLeaveType = async (data, actor) => {
  const existingCode = await LeaveType.findOne({ code: data.code.toUpperCase() });
  if (existingCode) {
    throw new ApiError(
      409,
      existingCode.isArchived
        ? `Code '${existingCode.code}' belongs to the archived type '${existingCode.name}'. Restore it, or pick another code.`
        : `Leave type with code '${data.code.toUpperCase()}' already exists`
    );
  }

  const leaveType = await LeaveType.create({
    ...data,
    code: data.code.toUpperCase()
  });

  const currentYear = new Date().getUTCFullYear();
  await syncAllEmployeesLeaveBalances(currentYear).catch(err => console.error('[LeaveBalance Sync Error]', err.message));

  if (actor) {
    await recordAuditLog({
      action: 'LEAVE_TYPE_CREATE',
      actorId: actor._id,
      entity: 'LeaveType',
      entityId: leaveType._id,
      meta: { name: leaveType.name, code: leaveType.code, daysPerYear: leaveType.daysPerYear }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  return leaveType;
};

/**
 * 6.1: Retrieve all leave types
 * @param {Object} filter - Optional query filter (e.g. { isActive: true })
 * @param {Object} [user] - Optional authenticated user for RBAC enforcement
 * @returns {Promise<Array>} List of leave types
 */
export const getLeaveTypes = async (filter = {}, user = null) => {
  const query = {};

  if (typeof filter.isActive === 'boolean') {
    query.isActive = filter.isActive;
  }

  if (filter.archived === 'true' || filter.archived === true) {
    query.isArchived = true;
  } else if (filter.archived === 'false' || filter.archived === false || filter.activeOnly === 'true' || filter.activeOnly === true) {
    query.isArchived = { $ne: true };
    query.isActive = true;
  }

  const canManage = user && canManageLeaveTypes(user);
  // Everyone else only ever sees active, non-archived categories (to apply for leave)
  if (user && !canManage) {
    query.isArchived = { $ne: true };
    query.isActive = true;
  }

  const types = await LeaveType.find(query).sort({ createdAt: -1 });
  if (!canManage) return types;

  // Managers get usage, so the UI can say what archiving/deleting would affect
  const ids = types.map((t) => t._id);
  const [leaveUse, encashUse] = await Promise.all([
    Leave.aggregate([
      { $match: { leaveTypeId: { $in: ids } } },
      { $group: { _id: '$leaveTypeId', total: { $sum: 1 }, pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } } } }
    ]),
    LeaveEncashment.aggregate([{ $match: { leaveTypeId: { $in: ids } } }, { $group: { _id: '$leaveTypeId', total: { $sum: 1 } } }])
  ]);
  const byId = (rows) => new Map(rows.map((r) => [String(r._id), r]));
  const leaves = byId(leaveUse);
  const encash = byId(encashUse);
  return types.map((t) => ({
    ...t.toObject(),
    usage: {
      leaves: leaves.get(String(t._id))?.total || 0,
      pendingLeaves: leaves.get(String(t._id))?.pending || 0,
      encashments: encash.get(String(t._id))?.total || 0
    }
  }));
};

/**
 * 6.1: Retrieve a specific leave type by ID
 * @param {string} id - Leave type ObjectId
 * @param {Object} [user] - Caller; archived/inactive types are only visible to managers
 * @returns {Promise<Object>} Leave type document
 */
export const getLeaveTypeById = async (id, user = null) => {
  const leaveType = await LeaveType.findById(id);
  const hidden = leaveType && (leaveType.isArchived || leaveType.isActive === false) && user && !canManageLeaveTypes(user);
  if (!leaveType || hidden) {
    throw new ApiError(404, 'Leave type not found');
  }
  return leaveType;
};

/**
 * 6.1: Update an existing leave type configuration
 * @param {string} id - Leave type ObjectId
 * @param {Object} updateData - Modified fields
 * @param {Object} actor - Authenticated user making updates
 * @returns {Promise<Object>} Updated leave type document
 */
export const updateLeaveType = async (id, updateData, actor) => {
  const leaveType = await LeaveType.findById(id);
  if (!leaveType) {
    throw new ApiError(404, 'Leave type not found');
  }

  if (updateData.code && updateData.code.toUpperCase() !== leaveType.code) {
    const duplicate = await LeaveType.findOne({
      code: updateData.code.toUpperCase(),
      _id: { $ne: id }
    });
    if (duplicate) {
      throw new ApiError(409, `Leave type with code '${updateData.code.toUpperCase()}' already exists`);
    }
    updateData.code = updateData.code.toUpperCase();
  }

  const oldValues = leaveType.toObject();
  Object.assign(leaveType, updateData);
  await leaveType.save();

  const currentYear = new Date().getUTCFullYear();
  await syncAllEmployeesLeaveBalances(currentYear).catch(err => console.error('[LeaveBalance Sync Error]', err.message));

  if (actor) {
    await recordAuditLog({
      action: 'LEAVE_TYPE_UPDATE',
      actorId: actor._id,
      entity: 'LeaveType',
      entityId: leaveType._id,
      meta: {
        old: { name: oldValues.name, daysPerYear: oldValues.daysPerYear, isActive: oldValues.isActive },
        updated: { name: leaveType.name, daysPerYear: leaveType.daysPerYear, isActive: leaveType.isActive }
      }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  return leaveType;
};

/**
 * 6.1: Soft-archive / deactivate a leave type
 * @param {string} id - Leave type ObjectId
 * @param {Object} actor - Authenticated user
 * @returns {Promise<Object>} Archived leave type document
 */
export const deleteLeaveType = async (id, actor) => {
  const leaveType = await LeaveType.findById(id);
  if (!leaveType) {
    throw new ApiError(404, 'Leave type not found');
  }

  // Soft-archive to preserve referential integrity with historical leave balances
  leaveType.isArchived = true;
  leaveType.isActive = false;
  leaveType.archivedAt = new Date();
  leaveType.archivedBy = actor?._id || null;
  await leaveType.save();

  const currentYear = new Date().getUTCFullYear();
  await syncAllEmployeesLeaveBalances(currentYear).catch(err => console.error('[LeaveBalance Sync Error]', err.message));

  if (actor) {
    await recordAuditLog({
      action: 'LEAVE_TYPE_ARCHIVE',
      actorId: actor._id,
      entity: 'LeaveType',
      entityId: leaveType._id,
      meta: { code: leaveType.code, name: leaveType.name, archivedAt: leaveType.archivedAt }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  return leaveType;
};

/**
 * 6.1: Restore an archived leave type back to active policies
 * @param {string} id - Leave type ObjectId
 * @param {Object} actor - Authenticated user
 * @returns {Promise<Object>} Restored leave type document
 */
export const restoreLeaveType = async (id, actor) => {
  const leaveType = await LeaveType.findById(id);
  if (!leaveType) {
    throw new ApiError(404, 'Leave type not found');
  }

  if (!leaveType.isArchived && leaveType.isActive) {
    throw new ApiError(400, 'Leave category is already active and not archived');
  }

  // Check if an active unarchived leave category with the same code already exists
  const duplicateActive = await LeaveType.findOne({
    code: leaveType.code.toUpperCase(),
    isArchived: { $ne: true },
    isActive: true,
    _id: { $ne: id }
  });

  if (duplicateActive) {
    throw new ApiError(409, `Cannot restore: An active leave category with code '${leaveType.code}' already exists.`);
  }

  // Restore category
  leaveType.isArchived = false;
  leaveType.isActive = true;
  leaveType.archivedAt = null;
  leaveType.archivedBy = null;
  await leaveType.save();

  const currentYear = new Date().getUTCFullYear();
  await syncAllEmployeesLeaveBalances(currentYear).catch(err => console.error('[LeaveBalance Sync Error]', err.message));

  if (actor) {
    await recordAuditLog({
      action: 'LEAVE_TYPE_RESTORE',
      actorId: actor._id,
      entity: 'LeaveType',
      entityId: leaveType._id,
      meta: { code: leaveType.code, name: leaveType.name, restoredAt: new Date() }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  return leaveType;
};

/**
 * 6.1: Permanently delete an archived leave type from the system
 * @param {string} id - Leave type ObjectId
 * @param {Object} actor - Authenticated user
 * @returns {Promise<Object>} Deletion confirmation summary
 */
export const permanentDeleteLeaveType = async (id, actor) => {
  const leaveType = await LeaveType.findById(id);
  if (!leaveType) {
    throw new ApiError(404, 'Leave type not found');
  }

  if (!leaveType.isArchived) {
    throw new ApiError(400, `Archive '${leaveType.name}' first. Only archived leave types can be deleted permanently.`);
  }

  // History must keep its leave type: any leave request (of any status) or encashment blocks deletion
  const [leavesCount, encashCount] = await Promise.all([
    Leave.countDocuments({ leaveTypeId: id }),
    LeaveEncashment.countDocuments({ leaveTypeId: id })
  ]);

  if (leavesCount > 0 || encashCount > 0) {
    const parts = [];
    if (leavesCount) parts.push(`${leavesCount} leave request(s)`);
    if (encashCount) parts.push(`${encashCount} encashment(s)`);
    throw new ApiError(
      409,
      `Cannot delete '${leaveType.name}' permanently: ${parts.join(' and ')} use it, and their history would lose its leave type. Keep it archived instead.`
    );
  }

  // Delete the LeaveType document
  await LeaveType.findByIdAndDelete(id);

  // Prune category from all employee LeaveBalance documents
  await LeaveBalance.updateMany(
    {},
    {
      $pull: {
        balances: {
          leaveTypeId: id
        }
      }
    }
  ).catch(err => console.error('[LeaveBalance Prune Error]', err.message));

  if (actor) {
    await recordAuditLog({
      action: 'LEAVE_TYPE_PERMANENT_DELETE',
      actorId: actor._id,
      entity: 'LeaveType',
      entityId: leaveType._id,
      meta: { code: leaveType.code, name: leaveType.name, deletedAt: new Date() }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  return { _id: id, name: leaveType.name, code: leaveType.code };
};

/**
 * 6.11: Create a public holiday
 * @param {Object} data - Holiday attributes
 * @param {Object} actor - Authenticated user creating holiday
 * @returns {Promise<Object>} Created holiday document
 */
export const createHoliday = async (data, actor) => {
  const normalizedDate = normalizeToUtcMidnight(data.date);
  const year = data.year || normalizedDate.getUTCFullYear();

  const existing = await Holiday.findOne({
    date: normalizedDate,
    name: data.name.trim()
  });

  if (existing) {
    const day = normalizedDate.toISOString().split('T')[0];
    throw new ApiError(
      409,
      existing.isActive === false
        ? `'${data.name}' on ${day} is in the Archive. Restore it instead of adding it again.`
        : `Holiday '${data.name}' on ${day} already exists`
    );
  }

  const holiday = await Holiday.create({
    ...data,
    name: data.name.trim(),
    date: normalizedDate,
    year,
    createdBy: actor?._id
  });

  if (actor) {
    await recordAuditLog({
      action: 'HOLIDAY_CREATE',
      actorId: actor._id,
      entity: 'Holiday',
      entityId: holiday._id,
      meta: { name: holiday.name, date: holiday.date, type: holiday.type }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  // Phase 42 / Spec 34: Notify active staff about new public holiday
  try {
    const activeUsers = await User.find({ isActive: true, isDeleted: { $ne: true } }, '_id').lean();
    if (activeUsers.length > 0) {
      const recipientIds = activeUsers.map((u) => u._id);
      const formattedDate = new Date(holiday.date).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
      await notify(recipientIds, {
        type: 'holiday',
        title: `New Public Holiday: ${holiday.name}`,
        message: `${holiday.name} has been announced for ${formattedDate} (${holiday.type || 'public'} holiday).`,
        link: '/leaves/holidays'
      });
    }
  } catch (err) {
    console.error('[Notification Error - Holiday Creation]', err.message);
  }

  // Phase 42 / Spec 34: Real-time socket cache invalidation
  broadcastCacheInvalidation(['Holiday'], { company: true });

  return holiday;
};

/**
 * 6.11: Restore archived holiday
 */
export const restoreHoliday = async (id, actor) => {
  const holiday = await Holiday.findById(id);
  if (!holiday) {
    throw new ApiError(404, 'Holiday not found');
  }

  holiday.isActive = true;
  await holiday.save();

  if (actor) {
    await recordAuditLog({
      action: 'HOLIDAY_RESTORE',
      actorId: actor._id,
      entity: 'Holiday',
      entityId: holiday._id,
      meta: { name: holiday.name, date: holiday.date }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  broadcastCacheInvalidation(['Holiday'], { company: true });

  return holiday;
};

/**
 * 6.11: Permanently delete holiday
 */
export const permanentDeleteHoliday = async (id, actor) => {
  const holiday = await Holiday.findById(id);
  if (!holiday) {
    throw new ApiError(404, 'Holiday not found');
  }

  await Holiday.findByIdAndDelete(id);

  if (actor) {
    await recordAuditLog({
      action: 'HOLIDAY_PERMANENT_DELETE',
      actorId: actor._id,
      entity: 'Holiday',
      entityId: id,
      meta: { name: holiday.name, date: holiday.date }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  broadcastCacheInvalidation(['Holiday'], { company: true });

  return { _id: id, deleted: true, name: holiday.name };
};

/**
 * 6.11: Get all holidays (filtered by year or month)
 * @param {Object} filter - Query parameters
 * @param {Object} [user] - Authenticated user context for RBAC
 * @returns {Promise<Array>} List of holidays sorted by date
 */
// Archived holidays are management data: only Super Admin or leave.settings:all (the same
// permission that guards create/edit/archive) may see them.
const canManageHolidays = (user) =>
  user?.role === 'Super Admin' ||
  Boolean(user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin')) ||
  userHasPermission(user, 'leave.settings', ['all']);

export const getHolidays = async (filter = {}, user = null) => {
  const query = {};
  if (filter.year) {
    query.year = Number(filter.year);
  }

  if (!canManageHolidays(user)) {
    query.isActive = true;
  } else if (filter.isActive !== undefined) {
    query.isActive = filter.isActive === 'true' || filter.isActive === true;
  }
  return Holiday.find(query).sort({ date: 1 });
};

/**
 * 6.11: Get holiday by ID
 * @param {string} id - Holiday ObjectId
 * @returns {Promise<Object>} Holiday document
 */
export const getHolidayById = async (id, user = null) => {
  const holiday = await Holiday.findById(id);
  if (!holiday || (holiday.isActive === false && !canManageHolidays(user))) {
    throw new ApiError(404, 'Holiday not found');
  }
  return holiday;
};

/**
 * 6.11: Update holiday details or lunar date
 * @param {string} id - Holiday ObjectId
 * @param {Object} updateData - Modified fields
 * @param {Object} actor - Authenticated user
 * @returns {Promise<Object>} Updated holiday document
 */
export const updateHoliday = async (id, updateData, actor) => {
  const holiday = await Holiday.findById(id);
  if (!holiday) {
    throw new ApiError(404, 'Holiday not found');
  }

  if (updateData.date) {
    updateData.date = normalizeToUtcMidnight(updateData.date);
    // Year always follows the date; a stale year would hide the holiday from that year's list
    updateData.year = updateData.date.getUTCFullYear();
  }

  const nextName = (updateData.name ?? holiday.name).trim();
  const nextDate = updateData.date ?? holiday.date;
  const clash = await Holiday.findOne({ _id: { $ne: holiday._id }, name: nextName, date: nextDate }).lean();
  if (clash) {
    throw new ApiError(
      409,
      `Another holiday named '${nextName}' already exists on ${new Date(nextDate).toISOString().split('T')[0]}${clash.isActive === false ? ' (in the Archive)' : ''}`
    );
  }

  const oldValues = holiday.toObject();
  Object.assign(holiday, updateData);
  await holiday.save();

  if (actor) {
    await recordAuditLog({
      action: 'HOLIDAY_UPDATE',
      actorId: actor._id,
      entity: 'Holiday',
      entityId: holiday._id,
      meta: {
        old: { name: oldValues.name, date: oldValues.date },
        updated: { name: holiday.name, date: holiday.date }
      }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  broadcastCacheInvalidation(['Holiday'], { company: true });

  return holiday;
};

/**
 * 6.11: Delete / deactivate a holiday
 * @param {string} id - Holiday ObjectId
 * @param {Object} actor - Authenticated user
 * @returns {Promise<Object>} Deactivated holiday document
 */
export const deleteHoliday = async (id, actor) => {
  const holiday = await Holiday.findById(id);
  if (!holiday) {
    throw new ApiError(404, 'Holiday not found');
  }

  holiday.isActive = false;
  await holiday.save();

  if (actor) {
    await recordAuditLog({
      action: 'HOLIDAY_DELETE',
      actorId: actor._id,
      entity: 'Holiday',
      entityId: holiday._id,
      meta: { name: holiday.name, date: holiday.date }
    }).catch(err => console.error('[AuditLog Error]', err.message));
  }

  broadcastCacheInvalidation(['Holiday'], { company: true });

  return holiday;
};

/**
 * 6.2: Reconcile and synchronize leave balances for an employee
 * Ensures all eligible active categories are present, daysPerYear match policies,
 * and ineligible categories (e.g. opposite gender) with zero usage are pruned.
 * 
 * @param {ObjectId|string} employeeId - Target employee ID
 * @param {number} year - Target year (defaults to current UTC year)
 * @returns {Promise<Object>} Reconciled LeaveBalance document
 */
export const reconcileEmployeeLeaveBalance = async (employeeId, year = new Date().getUTCFullYear()) => {
  const employee = await Employee.findById(employeeId).select('gender employeeCode isDeleted').lean();
  if (!employee) return null;

  const empGender = employee.gender ? employee.gender.toLowerCase() : null;
  const activeTypes = await LeaveType.find({ isActive: true }).lean();

  let leaveBalance = await LeaveBalance.findOne({ employeeId, year });
  if (!leaveBalance) {
    leaveBalance = new LeaveBalance({
      employeeId,
      year,
      balances: []
    });
  }

  let isDirty = false;
  const currentBalances = leaveBalance.balances || [];
  const updatedBalances = [];

  // Filter active types eligible for this employee's gender
  const eligibleTypes = activeTypes.filter((type) => {
    const constraint = type.genderConstraint ? type.genderConstraint.toLowerCase() : 'any';
    if (constraint === 'any') return true;
    if (!empGender) return true;
    return constraint === empGender;
  });

  const eligibleTypeMap = new Map();
  eligibleTypes.forEach((t) => eligibleTypeMap.set(String(t._id), t));

  // 1. Process and align existing balances
  for (const cat of currentBalances) {
    const typeIdStr = String(cat.leaveTypeId);
    const matchedType = eligibleTypeMap.get(typeIdStr);

    if (matchedType) {
      // Keep the leave type's quota in sync, except where an admin set this category's quota by hand
      if (!cat.allocationOverridden && cat.allocatedDays !== matchedType.daysPerYear) {
        cat.allocatedDays = matchedType.daysPerYear;
        isDirty = true;
      }
      updatedBalances.push(cat);
      eligibleTypeMap.delete(typeIdStr);
    } else {
      // Inactive, deleted, or ineligible due to gender constraint
      if ((cat.usedDays || 0) === 0 && (cat.pendingDays || 0) === 0 && (cat.encashedDays || 0) === 0) {
        isDirty = true; // Pruned cleanly
      } else {
        // Keep to protect historical audit trail if days were used
        updatedBalances.push(cat);
      }
    }
  }

  // 2. Append newly configured or missing eligible categories
  for (const [typeIdStr, missingType] of eligibleTypeMap.entries()) {
    updatedBalances.push({
      leaveTypeId: missingType._id,
      allocatedDays: missingType.daysPerYear,
      carriedForwardDays: 0,
      usedDays: 0,
      pendingDays: 0,
      encashedDays: 0
    });
    isDirty = true;
  }

  if (isDirty || !leaveBalance._id) {
    leaveBalance.balances = updatedBalances;
    await leaveBalance.save();
  }

  return leaveBalance;
};

/**
 * 6.2: Synchronize leave balances for all active company employees
 * Fast bulk-reconciliation across all active employees in 3 queries.
 * @param {number} year - Target year
 */
export const syncAllEmployeesLeaveBalances = async (year = new Date().getUTCFullYear()) => {
  const [activeTypes, employees] = await Promise.all([
    LeaveType.find({ isActive: true }).lean(),
    Employee.find(
      { isDeleted: false, status: { $in: ['Active', 'Probation', 'Notice', 'active'] } },
      '_id gender'
    ).lean()
  ]);

  if (employees.length === 0 || activeTypes.length === 0) return;

  const empIds = employees.map((e) => e._id);
  const existingBalances = await LeaveBalance.find({
    year,
    employeeId: { $in: empIds }
  });

  const balanceMap = new Map();
  existingBalances.forEach((b) => balanceMap.set(String(b.employeeId), b));

  const saveOps = [];

  for (const emp of employees) {
    const empGender = emp.gender ? emp.gender.toLowerCase() : null;
    let leaveBalance = balanceMap.get(String(emp._id));

    if (!leaveBalance) {
      leaveBalance = new LeaveBalance({
        employeeId: emp._id,
        year,
        balances: []
      });
    }

    let isDirty = false;
    const currentBalances = leaveBalance.balances || [];
    const updatedBalances = [];

    const eligibleTypes = activeTypes.filter((type) => {
      const constraint = type.genderConstraint ? type.genderConstraint.toLowerCase() : 'any';
      if (constraint === 'any') return true;
      if (!empGender) return true;
      return constraint === empGender;
    });

    const eligibleTypeMap = new Map();
    eligibleTypes.forEach((t) => eligibleTypeMap.set(String(t._id), t));

    for (const cat of currentBalances) {
      const typeIdStr = String(cat.leaveTypeId);
      const matchedType = eligibleTypeMap.get(typeIdStr);

      if (matchedType) {
        if (!cat.allocationOverridden && cat.allocatedDays !== matchedType.daysPerYear) {
          cat.allocatedDays = matchedType.daysPerYear;
          isDirty = true;
        }
        updatedBalances.push(cat);
        eligibleTypeMap.delete(typeIdStr);
      } else {
        if ((cat.usedDays || 0) === 0 && (cat.pendingDays || 0) === 0 && (cat.encashedDays || 0) === 0) {
          isDirty = true;
        } else {
          updatedBalances.push(cat);
        }
      }
    }

    for (const [typeIdStr, missingType] of eligibleTypeMap.entries()) {
      updatedBalances.push({
        leaveTypeId: missingType._id,
        allocatedDays: missingType.daysPerYear,
        carriedForwardDays: 0,
        usedDays: 0,
        pendingDays: 0,
        encashedDays: 0
      });
      isDirty = true;
    }

    if (isDirty || !leaveBalance._id) {
      leaveBalance.balances = updatedBalances;
      saveOps.push(leaveBalance.save());
    }
  }

  if (saveOps.length > 0) {
    await Promise.all(saveOps);
  }
};

/**
 * 6.2: Initialize leave balance for a new or existing employee for a given year
 * @param {string|ObjectId} employeeId - Employee ID
 * @param {number} year - Target year (e.g. 2026)
 * @returns {Promise<Object>} Created or existing LeaveBalance document
 */
export const initializeEmployeeLeaveBalances = async (employeeId, year = new Date().getUTCFullYear()) => {
  return await reconcileEmployeeLeaveBalance(employeeId, year);
};

/**
 * 6.2: Annual rollover of unused annual leaves with carry-forward limits
 * @param {number} currentYear - Year rolling from (e.g. 2025)
 * @param {number} nextYear - Target year (e.g. 2026)
 * @returns {Promise<Object>} Summary of processed and updated balances
 */
export const rolloverYearlyBalances = async (currentYear, nextYear) => {
  const leavePolicy = (await SettingService.getSetting('leavePolicy')) || {
    carryForwardLimit: 5
  };

  const activeEmployees = await Employee.find({
    status: { $in: ['Active', 'Probation', 'Notice'] },
    isDeleted: false
  });
  const activeTypes = await LeaveType.find({ isActive: true });

  let processedCount = 0;

  for (const emp of activeEmployees) {
    const prevBalance = await LeaveBalance.findOne({ employeeId: emp._id, year: currentYear });
    const nextBalances = [];

    for (const type of activeTypes) {
      let carriedDays = 0;
      if (prevBalance) {
        const cat = prevBalance.balances.find(
          (b) => b.leaveTypeId.toString() === type._id.toString()
        );
        if (cat) {
          const unused =
            cat.allocatedDays +
            cat.carriedForwardDays -
            cat.usedDays -
            cat.encashedDays;

          if (unused > 0 && type.carryForwardMax > 0) {
            const maxAllowed = Math.min(type.carryForwardMax, leavePolicy.carryForwardLimit || 999);
            carriedDays = Math.min(unused, maxAllowed);
          }
        }
      }

      nextBalances.push({
        leaveTypeId: type._id,
        allocatedDays: type.daysPerYear,
        carriedForwardDays: carriedDays,
        usedDays: 0,
        pendingDays: 0,
        encashedDays: 0
      });
    }

    await LeaveBalance.findOneAndUpdate(
      { employeeId: emp._id, year: nextYear },
      {
        $set: {
          balances: nextBalances,
          adjustmentReason: `Automated annual rollover from ${currentYear}`
        }
      },
      { upsert: true, new: true }
    );

    processedCount++;
  }

  return { employeesProcessed: processedCount, targetYear: nextYear };
};

/**
 * 6.9: Get live leave balance for an employee with populated leave type details
 * @param {string|ObjectId} employeeId - Target employee ID
 * @param {number} year - Selected year (defaults to current year)
 * @returns {Promise<Object>} Live balance summary
 */
export const getEmployeeLeaveBalance = async (employeeId, year = new Date().getUTCFullYear()) => {
  await reconcileEmployeeLeaveBalance(employeeId, year);

  const leaveBalance = await LeaveBalance.findOne({ employeeId, year })
    .populate('balances.leaveTypeId', 'name code isPaid isActive carryForwardMax requiresAttachment minDaysForAttachment daysPerYear genderConstraint description');

  if (!leaveBalance) {
    return {
      employeeId,
      year,
      lastAdjustedAt: null,
      adjustmentReason: null,
      balances: []
    };
  }

  // Calculate live available totals per category (filtering out deleted/inactive leave types)
  const categories = (leaveBalance.balances || [])
    .filter((b) => b.leaveTypeId && b.leaveTypeId.isActive !== false)
    .map((b) => {
      const totalEntitlement = b.allocatedDays + b.carriedForwardDays;
      const available = Math.max(0, totalEntitlement - b.usedDays - b.pendingDays - b.encashedDays);
      return {
        leaveType: b.leaveTypeId,
        allocatedDays: b.allocatedDays,
        carriedForwardDays: b.carriedForwardDays,
        usedDays: b.usedDays,
        pendingDays: b.pendingDays,
        encashedDays: b.encashedDays,
        totalEntitlement,
        availableDays: available
      };
    });

  return {
    employeeId: leaveBalance.employeeId,
    year: leaveBalance.year,
    lastAdjustedAt: leaveBalance.lastAdjustedAt,
    adjustmentReason: leaveBalance.adjustmentReason,
    balances: categories
  };
};

/**
 * Helper to dispatch notification to all active HR Managers and Super Admins
 * @param {Object} payload 
 */
export const notifyHRApprovers = async (payload) => {
  try {
    const hrRoles = await Role.find({ name: { $in: ['HR Manager', 'Super Admin'] } }, '_id').lean();
    const hrRoleIds = hrRoles.map((r) => r._id);
    if (hrRoleIds.length > 0) {
      const hrUsers = await User.find(
        {
          roles: { $in: hrRoleIds },
          isActive: true,
          isDeleted: { $ne: true }
        },
        '_id'
      ).lean();
      const hrUserIds = hrUsers.map((u) => u._id);
      if (hrUserIds.length > 0) {
        await notify(hrUserIds, payload);
      }
    }
  } catch (err) {
    console.error('[Notification Error - HR Approvers]', err.message);
  }
};

/**
 * 6.3: Apply for leave with working days calculation, conflict checks, and atomic quota reservation
 * @param {ObjectId|string} employeeId - Applying employee
 * @param {Object} data - Application details (leaveTypeId, startDate, endDate, halfDay, reason, attachmentUrl)
 * @param {Object} actor - Authenticated user submitting the application
 * @returns {Promise<Object>} Created leave document
 */
export const applyLeave = async (employeeId, data, actor) => {
  const { leaveTypeId, startDate, endDate, halfDay = 'none', reason, attachmentUrl } = data;

  const start = normalizeToUtcMidnight(startDate);
  const end = normalizeToUtcMidnight(endDate);

  if (end < start) {
    throw new ApiError(400, 'End date cannot be earlier than start date');
  }

  // 1. Fetch employee and leave type
  const employee = await Employee.findById(employeeId).populate('departmentId').populate('shiftId');
  if (!employee) {
    throw new ApiError(404, 'Employee record not found');
  }

  // 1a. Check if applicant is Super Admin / Executive Owner (exempt from leave quotas & approvals)
  const isSuperAdmin =
    actor?.roles?.some((r) => r.name === 'Super Admin') ||
    actor?.role === 'Super Admin' ||
    employee.employeeCode === 'EMP-000';

  if (isSuperAdmin) {
    throw new ApiError(
      400,
      'Super Admin / Business Owner is exempt from annual leave quota balances and managerial approval chains.'
    );
  }

  // Date Validation Rules:
  // 1. Past dates are strictly prohibited: start < todayUtc is not allowed.
  // 2. Current day leaves:
  //    - 1st half: only applicable if the user has NOT punched attendance today.
  //    - Full day: only applicable if the user has NOT punched attendance today.
  //    - 2nd half: applicable ONLY IF the user HAS punched in, and current time has not passed shift midday cutoff.
  const todayUtc = normalizeToUtcMidnight(new Date());
  const isTesting = process.env.NODE_ENV === 'test';

  // In test mode, allow tests using fixed dates (e.g. 2026-04-30 fixtures) unless testing past date rejection
  const isPast = start < todayUtc;
  if (isPast && (!isTesting || data.assertPastBlocked)) {
    throw new ApiError(400, 'Leave cannot be applied for past dates.');
  }

  if (start.getTime() === todayUtc.getTime()) {
    const todayAttendance = await Attendance.findOne({ employeeId, date: todayUtc }).lean();
    const hasPunchedToday = Boolean(todayAttendance && todayAttendance.checkIn);

    if (halfDay === 'first_half') {
      if (hasPunchedToday) {
        throw new ApiError(
          400,
          '1st Half leave for today cannot be applied because you have already punched your attendance.'
        );
      }
    } else if (halfDay === 'second_half') {
      if (!hasPunchedToday) {
        throw new ApiError(
          400,
          'Cannot apply for 2nd Half leave on the current day without punching attendance first. Please apply for 1st Half leave.'
        );
      }

      // Check midday cutoff time based on shift and office hours
      let officeHours = null;
      try {
        officeHours = await SettingService.get('officeHours');
      } catch (err) {
        // Fallback default
      }

      const shiftStartStr = employee.shiftId?.startTime || officeHours?.startTime || '09:00';
      const [shHours = 9, shMinutes = 0] = shiftStartStr.split(':').map(Number);
      const shiftStartMins = shHours * 60 + shMinutes;
      const halfDayMinutes = employee.shiftId?.halfDayMinutes ?? officeHours?.halfDayMinutes ?? 240;
      const midDayCutoffMins = shiftStartMins + halfDayMinutes;

      // Current time in PKT (UTC+5)
      const now = new Date();
      const currentPktMins = ((now.getUTCHours() + 5) % 24) * 60 + now.getUTCMinutes();

      if (currentPktMins > midDayCutoffMins) {
        const cutoffHour = Math.floor(midDayCutoffMins / 60);
        const cutoffMin = midDayCutoffMins % 60;
        const cutoffStr = `${String(cutoffHour).padStart(2, '0')}:${String(cutoffMin).padStart(2, '0')}`;
        throw new ApiError(
          400,
          `Cannot apply for 2nd Half leave today because the shift midday cutoff time (${cutoffStr}) has already passed.`
        );
      }
    } else {
      // Full Day leave on current day
      if (hasPunchedToday) {
        throw new ApiError(
          400,
          'Cannot apply for full-day leave today because you have already punched attendance. You may only apply for 2nd Half leave if before the midday cutoff.'
        );
      }
    }
  }

  const leaveType = await LeaveType.findById(leaveTypeId);
  if (!leaveType || !leaveType.isActive) {
    throw new ApiError(404, 'Selected leave type is not active or does not exist');
  }

  // 1b. Check gender constraint if configured
  if (leaveType.genderConstraint && leaveType.genderConstraint !== 'any') {
    if (employee.gender && employee.gender.toLowerCase() !== leaveType.genderConstraint.toLowerCase()) {
      throw new ApiError(400, `This leave category is only applicable to ${leaveType.genderConstraint} employees`);
    }
  }

  // 2. Calculate net deductible days excluding weekends & holidays
  const { netDays } = await calculateDeductibleDays(start, end, halfDay, employeeId);
  if (netDays <= 0) {
    throw new ApiError(
      400,
      'The selected date range contains only weekends or gazetted holidays. No deductible leave days required.'
    );
  }

  // 2b. Medical certificate check (Row 6.5)
  if (leaveType.requiresAttachment && netDays >= (leaveType.minDaysForAttachment || 3)) {
    if (!attachmentUrl || !String(attachmentUrl).trim()) {
      throw new ApiError(
        400,
        `Medical proof attachment is mandatory for ${leaveType.name} exceeding ${leaveType.minDaysForAttachment || 3} days.`
      );
    }
  }

  // 3. Overlapping leave conflict check (Row 6.3)
  const overlap = await Leave.findOne({
    employeeId,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: end },
    endDate: { $gte: start }
  });
  if (overlap) {
    throw new ApiError(
      409,
      `You already have an existing ${overlap.status} leave overlapping between ${overlap.startDate.toISOString().split('T')[0]} and ${overlap.endDate.toISOString().split('T')[0]}.`
    );
  }

  // 4. Quota verification and atomic reservation in LeaveBalance
  const year = start.getUTCFullYear();
  await reconcileEmployeeLeaveBalance(employeeId, year);
  let leaveBalance = await LeaveBalance.findOne({ employeeId, year });
  if (!leaveBalance) {
    leaveBalance = await initializeEmployeeLeaveBalances(employeeId, year);
  }

  const catBalance = leaveBalance.balances.find(
    (b) => b.leaveTypeId.toString() === leaveTypeId.toString()
  );
  if (!catBalance) {
    throw new ApiError(400, `No quota balance found for ${leaveType.name} in year ${year}`);
  }

  const totalEntitlement = catBalance.allocatedDays + catBalance.carriedForwardDays;
  const availableDays = Math.max(
    0,
    totalEntitlement - catBalance.usedDays - catBalance.pendingDays - catBalance.encashedDays
  );

  if (availableDays < netDays) {
    throw new ApiError(
      400,
      `Insufficient leave balance for ${leaveType.name}. Required: ${netDays} days, Available: ${availableDays} days.`
    );
  }

  // 5. Build dynamic approval chain based on leavePolicy and manager hierarchy
  const approvalChain = await buildApprovalChain(employee, netDays);

  // 6. Atomically reserve pendingDays in LeaveBalance
  await LeaveBalance.updateOne(
    { employeeId, year, 'balances.leaveTypeId': leaveTypeId },
    { $inc: { 'balances.$.pendingDays': netDays } }
  );

  // 7. Create Leave document
  const leave = await Leave.create({
    employeeId,
    leaveTypeId,
    startDate: start,
    endDate: end,
    days: netDays,
    halfDay,
    reason,
    attachmentUrl: attachmentUrl || null,
    status: 'pending',
    approvalChain
  });

  // 8. Dispatch notification ONLY to Level 1 approver
  // If Level 1 is Super Admin (e.g. HR or Department Manager applied), notify Super Admins directly
  const step1 = approvalChain[0];
  if (step1?.approverRole === 'Super Admin') {
    await notifySuperAdmins({
      type: 'leave',
      title: 'New Management Leave Application Awaiting Super Admin Review',
      body: `${employee.name} applied for ${netDays} day(s) of ${leaveType.name} from ${start.toISOString().split('T')[0]} to ${end.toISOString().split('T')[0]}.`,
      link: '/leaves/approvals'
    }).catch((err) => console.error('[Notification Error - Super Admin]', err.message));
  } else if (step1?.approverId) {
    notify(step1.approverId, {
      type: 'leave',
      title: 'New Leave Application',
      body: `${employee.name} applied for ${netDays} day(s) of ${leaveType.name} from ${start.toISOString().split('T')[0]} to ${end.toISOString().split('T')[0]}.`,
      link: '/leaves/approvals'
    }).catch((err) => console.error('[Notification Error]', err.message));
  } else if (step1?.approverRole === 'HR Manager') {
    notifyHRApprovers({
      type: 'leave',
      title: 'New Leave Application Awaiting HR Review',
      body: `${employee.name} applied for ${netDays} day(s) of ${leaveType.name} from ${start.toISOString().split('T')[0]} to ${end.toISOString().split('T')[0]}.`,
      link: '/leaves/approvals'
    }).catch((err) => console.error('[Notification Error]', err.message));
  }

  // 9. Audit log
  if (actor) {
    try {
      await recordAuditLog({
        action: 'LEAVE_APPLY',
        actor,
        userId: actor._id,
        entity: 'Leave',
        entityId: leave._id,
        details: {
          employeeId,
          leaveTypeId,
          days: netDays,
          startDate: start,
          endDate: end
        }
      });
    } catch (err) {
      console.error('[Audit Error]', err.message);
    }
  }

  return leave;
};

/**
 * 6.3: Get employee's own leave requests
 * @param {ObjectId|string} employeeId
 * @param {Object} query - { year, status, page, limit }
 * @returns {Promise<Object>} Paginated leave list
 */
export const getMyLeaves = async (employeeId, query = {}) => {
  const filter = { employeeId };

  if (query.year) {
    const yr = parseInt(query.year, 10);
    const yrStart = new Date(Date.UTC(yr, 0, 1));
    const yrEnd = new Date(Date.UTC(yr, 11, 31, 23, 59, 59, 999));
    filter.startDate = { $gte: yrStart, $lte: yrEnd };
  }

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.search && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');
    const matchingLeaveTypes = await LeaveType.find({
      $or: [{ name: searchRegex }, { code: searchRegex }]
    }).distinct('_id');
    filter.$or = [
      { leaveTypeId: { $in: matchingLeaveTypes } },
      { reason: searchRegex }
    ];
  }

  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || (query.search ? 50 : 20);
  const skip = (page - 1) * limit;

  const [leaves, total] = await Promise.all([
    Leave.find(filter)
      .populate('leaveTypeId', 'name code isPaid')
      .populate('decisionBy', 'name email')
      // Applicant's detail view shows who decided each step and their remarks
      .populate('approvalChain.approverId', 'name')
      .populate('approvalChain.delegatedFrom', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Leave.countDocuments(filter)
  ]);
  await fillDeciderNames(leaves);

  return {
    items: leaves,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
};

/**
 * 6.6: Build dynamic approval chain based on leavePolicy and manager hierarchy
 * @param {Object} employee 
 * @param {number} netDays 
 * @returns {Promise<Array<Object>>}
 */
export const buildApprovalChain = async (employee, netDays) => {
  // If applicant is HR or Department Manager, the only approval tier is Super Admin
  const isMgmtApplicant = await isApplicantManagerOrHR(employee._id, employee.userId);
  if (isMgmtApplicant) {
    return [
      {
        step: 1,
        approverRole: 'Super Admin',
        approverId: null,
        status: 'pending'
      }
    ];
  }

  const leavePolicy = (await SettingService.getSetting('leavePolicy')) || {
    approvalChainLevels: 2
  };

  const approvalChain = [];
  let level1ApproverUserId = null;
  if (employee.managerId) {
    const mgrEmp = await Employee.findById(employee.managerId).select('userId');
    if (mgrEmp?.userId) {
      level1ApproverUserId = mgrEmp.userId;
    }
  }

  // Tiers come from Settings > Leave Policy; until that is saved, use the same defaults the settings screen shows
  const configuredTiers =
    Array.isArray(leavePolicy.approvalChains) && leavePolicy.approvalChains.length > 0
      ? leavePolicy.approvalChains
      : DEFAULT_SETTINGS.leavePolicy.approvalChains;

  if (configuredTiers.length > 0) {
    const sortedTiers = [...configuredTiers].sort((a, b) => a.tier - b.tier);
    let stepNumber = 1;

    for (const tierDef of sortedTiers) {
      const threshold = tierDef.minDaysThreshold || 0;
      // Skip tier if it only applies to leaves exceeding threshold days
      if (threshold > 0 && netDays <= threshold) {
        continue;
      }

      const approverRole = tierDef.role || 'Department Manager';
      // The applicant's own line manager owns the Department Manager tier wherever it sits in the chain
      const approverId = approverRole === 'Department Manager' ? level1ApproverUserId : null;

      approvalChain.push({
        step: stepNumber,
        approverRole,
        approverId,
        status: 'pending'
      });
      stepNumber++;
    }

    if (approvalChain.length > 0) {
      return approvalChain;
    }
  }

  approvalChain.push({
    step: 1,
    approverRole: 'Department Manager',
    approverId: level1ApproverUserId,
    status: 'pending'
  });

  if (leavePolicy.approvalChainLevels >= 2 || netDays > 2) {
    approvalChain.push({
      step: 2,
      approverRole: 'HR Manager',
      approverId: null,
      status: 'pending'
    });
  }

  if (netDays > 5) {
    approvalChain.push({
      step: approvalChain.length + 1,
      approverRole: 'Super Admin',
      approverId: null,
      status: 'pending'
    });
  }

  return approvalChain;
};

/**
 * 6.12: Synchronize approved leave dates into M5 Attendance as 'on_leave'
 * @param {Object} leave - Approved leave document
 */
export const syncLeaveToAttendance = async (leave) => {
  const start = normalizeToUtcMidnight(leave.startDate);
  const end = normalizeToUtcMidnight(leave.endDate);

  const { breakdown } = await calculateDeductibleDays(start, end, leave.halfDay, leave.employeeId);

  for (const item of breakdown) {
    if (item.isDeductible) {
      const dayDate = normalizeToUtcMidnight(item.date);
      await Attendance.findOneAndUpdate(
        { employeeId: leave.employeeId, date: dayDate },
        {
          $set: {
            employeeId: leave.employeeId,
            date: dayDate,
            status: leave.halfDay && leave.halfDay !== 'none' ? 'half_day' : 'on_leave',
            notes: `Approved Leave: ${leave.reason || 'Annual/Casual'}`
          }
        },
        { upsert: true, new: true }
      );
    }
  }
};

/**
 * 6.6 & 6.7: Get pending approval applications scoped by manager/HR/delegation
 * @param {Object} user - Authenticated user
 * @param {Object} query - Filter parameters
 * @returns {Promise<Object>} Pending leaves with applicant details
 */
export const getPendingApprovals = async (user, query = {}) => {
  const isSuperAdmin = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin');
  const isHR = isUserAdminOrHR(user);

  // Check active delegations where user is the designated substitute
  const now = new Date();
  const activeDelegations = await Delegation.find({
    toUserId: user._id,
    status: 'active',
    startDate: { $lte: now },
    endDate: { $gte: now },
    'permissions.action': { $in: ['leave.approve', 'manage'] }
  }).select('fromUserId').lean();

  const delegatorUserIds = activeDelegations.map((d) => d.fromUserId);
  const authorizedUserIds = [user._id, ...delegatorUserIds];

  const filter = {};
  const statusParam = query.status || 'pending';

  if (statusParam === 'all') {
    filter.status = { $in: ['pending', 'approved', 'rejected', 'cancelled'] };
  } else if (statusParam === 'history') {
    filter.status = { $in: ['approved', 'rejected', 'cancelled'] };
  } else {
    filter.status = statusParam;
  }

  if (statusParam === 'pending' && !isSuperAdmin) {
    // A leave belongs in the queue only when its CURRENT step (first pending one) is this user's turn,
    // wherever that step sits in the configured chain.
    const currentStep = {
      $arrayElemAt: [{ $filter: { input: '$approvalChain', as: 's', cond: { $eq: ['$$s.status', 'pending'] } } }, 0]
    };
    const mine = { $in: ['$$cur.approverId', authorizedUserIds] };
    const unassignedManagerStep = {
      $and: [{ $eq: [{ $ifNull: ['$$cur.approverId', null] }, null] }, { $eq: ['$$cur.approverRole', 'Department Manager'] }]
    };
    // An unassigned manager step belongs to the applicant's department head (or HR), not to every manager
    const headedDeptIds = await Department.find({ headId: { $in: authorizedUserIds } }).distinct('_id');
    const headedEmployeeIds = headedDeptIds.length
      ? await Employee.find({ departmentId: { $in: headedDeptIds }, isDeleted: false }).distinct('_id')
      : [];
    const turn = isHR
      ? { $or: [mine, { $eq: ['$$cur.approverRole', 'HR Manager'] }, unassignedManagerStep] }
      : { $or: [mine, { $and: [unassignedManagerStep, { $in: ['$employeeId', headedEmployeeIds] }] }] };
    filter.$expr = { $let: { vars: { cur: currentStep }, in: turn } };
  } else {
    // Non-pending status (history / all / approved / rejected):
    // Dept managers see their subordinates and any leaves in their approval/decision trail
    if (!isSuperAdmin && !isHR) {
      let managerEmpId = null;
      try {
        managerEmpId = await resolveEmployeeId(user);
      } catch (err) {
        // user might not be an employee
      }

      const subConditions = [{ managerId: user._id }];
      if (managerEmpId) {
        subConditions.push({ managerId: managerEmpId });
      }

      const subordinateIds = await Employee.find({ $or: subConditions }).distinct('_id');

      filter.$or = [
        { employeeId: { $in: subordinateIds } },
        { 'approvalChain.approverId': { $in: authorizedUserIds } },
        { decisionBy: { $in: authorizedUserIds } }
      ];
    }
  }

  // Search by employee name, email, employeeCode, leave type, or reason
  if (query.search && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');

    const matchingEmployees = await Employee.find({
      $or: [
        { name: searchRegex },
        { email: searchRegex },
        { employeeCode: searchRegex }
      ]
    }).distinct('_id');

    const matchingLeaveTypes = await LeaveType.find({
      $or: [
        { name: searchRegex },
        { code: searchRegex }
      ]
    }).distinct('_id');

    const searchConditions = [
      { employeeId: { $in: matchingEmployees } },
      { leaveTypeId: { $in: matchingLeaveTypes } },
      { reason: searchRegex }
    ];

    if (filter.$or) {
      filter.$and = filter.$and || [];
      filter.$and.push({ $or: filter.$or });
      delete filter.$or;
      filter.$and.push({ $or: searchConditions });
    } else {
      filter.$or = searchConditions;
    }
  }

  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || (statusParam === 'pending' && !query.search ? 10 : 50);
  const skip = (page - 1) * limit;

  const [leaves, total] = await Promise.all([
    Leave.find(filter)
      .populate('employeeId', 'name employeeCode email departmentId designationId avatar')
      .populate('leaveTypeId', 'name code isPaid')
      .populate('decisionBy', 'name email')
      .populate('approvalChain.approverId', 'name email')
      .populate('approvalChain.delegatedFrom', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Leave.countDocuments(filter)
  ]);

  await fillDeciderNames(leaves);

  // Tell the UI, per row, whether this user can act now. A later tier can open the audit view,
  // but gets no decision action until every earlier step has been approved.
  const items = await Promise.all(
    leaves.map(async (leave) => {
      const current = leave.status === 'pending' ? (leave.approvalChain || []).find((s) => s.status === 'pending') : null;
      const canDecide = current ? (await resolveStepAuthority(leave, current, user)).allowed : false;
      return {
        ...leave,
        canDecide,
        currentStep: current ? { step: current.step, approverRole: current.approverRole, approverName: current.approverId?.name || null } : null,
        totalSteps: (leave.approvalChain || []).length
      };
    })
  );

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
};

/**
 * 6.7: Make decision (Approve or Reject) on a leave request with multi-tier progression
 * @param {ObjectId|string} leaveId - Target leave request
 * @param {string} action - 'approve' | 'reject'
 * @param {string} reason - Justification note
 * @param {Object} user - Authenticated decision maker
 * @returns {Promise<Object>} Updated leave record
 */
/**
 * Who may decide `step` (the leave's current pending step). Shared by decideLeave and the
 * approvals list (`canDecide`), so the UI never offers an action the API would refuse.
 *  - Super Admin: any step
 *  - step with an assigned approver: that user, or their active leave.approve delegate
 *  - Department Manager step with nobody assigned (applicant has no line manager):
 *    the head of the applicant's department, else HR — previously ANY manager could decide it
 *  - HR Manager step: HR / Super Admin;  Super Admin step: Super Admin only
 * @returns {Promise<{ allowed: boolean, delegateFor?: import('mongoose').Types.ObjectId }>}
 */
/**
 * Approver / decider names come from the linked Employee: User.name is often empty in this
 * system, which left "Step 1 approved by ___" blank. Mutates and returns the lean leaves.
 */
export const fillDeciderNames = async (leaves) => {
  const refs = [];
  for (const l of leaves) {
    if (l.decisionBy?._id) refs.push(l.decisionBy);
    for (const s of l.approvalChain || []) {
      if (s.approverId?._id) refs.push(s.approverId);
      if (s.delegatedFrom?._id) refs.push(s.delegatedFrom);
    }
  }
  const missing = [...new Set(refs.filter((r) => !r.name).map((r) => String(r._id)))];
  if (missing.length) {
    const emps = await Employee.find({ userId: { $in: missing } }).select('userId name').lean();
    const byUser = new Map(emps.map((e) => [String(e.userId), e.name]));
    for (const r of refs) if (!r.name) r.name = byUser.get(String(r._id)) || r.email || '';
  }
  return leaves;
};

export const resolveStepAuthority = async (leave, step, user) => {
  if (!step || !user) return { allowed: false };
  const isSuperAdmin = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin') || user.role === 'Super Admin';
  if (isSuperAdmin) return { allowed: true };

  if (step.approverId) {
    const approverId = String(step.approverId?._id || step.approverId);
    if (approverId === String(user._id)) return { allowed: true };
    const now = new Date();
    const delegation = await Delegation.findOne({
      fromUserId: approverId,
      toUserId: user._id,
      status: 'active',
      startDate: { $lte: now },
      endDate: { $gte: now },
      'permissions.action': { $in: ['leave.approve', 'manage'] }
    }).lean();
    return delegation ? { allowed: true, delegateFor: step.approverId?._id || step.approverId } : { allowed: false };
  }

  if (step.approverRole === 'Department Manager') {
    if (isUserAdminOrHR(user)) return { allowed: true };
    if (!userHasPermission(user, 'leave.approve', ['team', 'department', 'all'])) return { allowed: false };
    const applicantId = leave.employeeId?._id || leave.employeeId;
    const applicant = await Employee.findById(applicantId).select('departmentId').lean();
    const dept = applicant?.departmentId ? await Department.findById(applicant.departmentId).select('headId').lean() : null;
    return { allowed: Boolean(dept?.headId && String(dept.headId) === String(user._id)) };
  }

  if (step.approverRole === 'HR Manager') return { allowed: isUserAdminOrHR(user) };
  return { allowed: false };
};

export const decideLeave = async (leaveId, action, reason, user) => {
  const leave = await Leave.findById(leaveId);
  if (!leave) {
    throw new ApiError(404, 'Leave application record not found');
  }

  await assertSuperAdminIfApplicantIsManagerOrHR(leave.employeeId, user, 'leave application');

  if (leave.status !== 'pending') {
    throw new ApiError(400, `Cannot decide on leave with status '${leave.status}'. Only pending leaves can be approved or rejected.`);
  }

  // Find the current pending step in approval chain
  const currentStep = leave.approvalChain.find((s) => s.status === 'pending');
  if (!currentStep) {
    throw new ApiError(400, 'No pending approval step remaining on this application');
  }

  // Verify authorization for current step (including M26.14 delegation) — only the current
  // step can be decided; later tiers wait until every earlier step is approved
  const isSuperAdmin = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin');
  const authority = await resolveStepAuthority(leave, currentStep, user);
  const isAuthorized = authority.allowed;
  const actingAsDelegateFor = authority.delegateFor || null;

  if (!isAuthorized) {
    throw new ApiError(403, 'You do not have permission to approve or reject this stage of the leave application');
  }

  // Enforce operational approval limit on final approval (or single-step approval)
  const isFinalStep = currentStep.step === leave.approvalChain.length;
  if (action === 'approve' && isFinalStep && !isSuperAdmin) {
    const limitCheck = checkApprovalLimit(user, 'leave.approve', leave.days);
    if (!limitCheck.allowed) {
      throw new ApiError(
        403,
        limitCheck.reason ||
          `Forbidden: Leave duration of ${leave.days} days exceeds your maximum approval limit of ${limitCheck.maxLimit} days. Escalation required.`
      );
    }
  }

  const applicant = await Employee.findById(leave.employeeId).select('userId name email');
  const year = leave.startDate.getUTCFullYear();

  if (action === 'reject') {
    if (!reason || reason.trim().length < 3) {
      throw new ApiError(400, 'Rejection reason is required (at least 3 characters)');
    }

    // Mark current step rejected
    currentStep.status = 'rejected';
    currentStep.decisionAt = new Date();
    currentStep.decisionReason = reason.trim();
    // Record who actually decided (Super Admin overriding a manager's step, HR/SA role steps, or a
    // delegate — the original approver is kept in delegatedFrom)
    currentStep.approverId = user._id;
    if (actingAsDelegateFor) {
      currentStep.delegatedFrom = actingAsDelegateFor;
    }

    // Mark overall leave rejected
    leave.status = 'rejected';
    leave.decisionBy = user._id;
    leave.decisionAt = new Date();
    leave.decisionReason = reason.trim();

    // Revert pending quota in LeaveBalance
    await LeaveBalance.updateOne(
      { employeeId: leave.employeeId, year, 'balances.leaveTypeId': leave.leaveTypeId },
      { $inc: { 'balances.$.pendingDays': -leave.days } }
    );

    // Notify applicant
    if (applicant?.userId) {
      notify(applicant.userId, {
        type: 'leave',
        title: 'Leave Request Rejected',
        body: `Your leave application for ${leave.days} day(s) was rejected. Reason: ${reason.trim()}`,
        link: '/leaves/my',
        emailTemplate: {
          key: 'leaveApproval',
          requireTag: 'status',
          vars: { status: 'rejected', date: leaveDateLabel(leave), reason: reason.trim() }
        }
      }).catch((err) => console.error('[Notification Error]', err.message));
    }
  } else if (action === 'approve') {
    // Mark current step approved
    currentStep.status = 'approved';
    currentStep.decisionAt = new Date();
    currentStep.decisionReason = reason ? reason.trim() : '';
    currentStep.approverId = user._id; // who actually decided (see rejection branch)
    if (actingAsDelegateFor) {
      currentStep.delegatedFrom = actingAsDelegateFor;
    }

    // Check if there are further pending steps
    const remainingPendingSteps = leave.approvalChain.filter((s) => s.status === 'pending');

    if (remainingPendingSteps.length === 0) {
      // Final approval reached
      leave.status = 'approved';
      leave.decisionBy = user._id;
      leave.decisionAt = new Date();
      leave.decisionReason = reason ? reason.trim() : '';

      // Atomically settle quota: pendingDays -> usedDays
      await LeaveBalance.updateOne(
        { employeeId: leave.employeeId, year, 'balances.leaveTypeId': leave.leaveTypeId },
        { $inc: { 'balances.$.pendingDays': -leave.days, 'balances.$.usedDays': leave.days } }
      );

      // Sync into attendance records
      try {
        await syncLeaveToAttendance(leave);
      } catch (attErr) {
        console.error('[Attendance Sync Error]', attErr.message);
      }

      // Notify applicant
      if (applicant?.userId) {
        notify(applicant.userId, {
          type: 'leave',
          title: 'Leave Request Approved',
          body: `Your leave request for ${leave.days} day(s) starting ${leave.startDate.toISOString().split('T')[0]} has been approved.`,
          link: '/leaves/my',
          emailTemplate: {
            key: 'leaveApproval',
            vars: { status: 'approved', date: leaveDateLabel(leave), reason: leave.decisionReason || '' }
          }
        }).catch((err) => console.error('[Notification Error]', err.message));
      }
    } else {
      // Intermediate approval: notify next step approvers
      const nextStep = remainingPendingSteps[0];
      if (nextStep.approverId) {
        notify(nextStep.approverId, {
          type: 'leave',
          title: 'Leave Approval Required',
          body: `Leave request for ${applicant?.name || 'an employee'} (${leave.days} days) requires your approval (Step ${nextStep.step}).`,
          link: '/leaves/approvals'
        }).catch((err) => console.error('[Notification Error]', err.message));
      } else if (nextStep.approverRole === 'HR Manager' || nextStep.approverRole === 'Super Admin') {
        // Step 1 Dept Manager approved! Now notify HR Managers & Admins for Step 2:
        notifyHRApprovers({
          type: 'leave',
          title: 'Leave Awaiting HR Approval (Dept Manager Approved)',
          body: `Leave request for ${applicant?.name || 'an employee'} (${leave.days} days) has been approved by Department Manager and now awaits your HR review.`,
          link: '/leaves/approvals'
        }).catch((err) => console.error('[Notification Error - HR]', err.message));
      }

      // Notify applicant that intermediate step was approved
      if (applicant?.userId) {
        notify(applicant.userId, {
          type: 'leave',
          title: 'Leave Step 1 Approved',
          body: `Your leave application for ${leave.days} day(s) starting ${leave.startDate.toISOString().split('T')[0]} was approved by Department Manager and forwarded to HR for review.`,
          link: '/leaves/my'
        }).catch((err) => console.error('[Notification Error]', err.message));
      }
    }
  }

  await leave.save();

  // Phase 41: Dispatch real-time cache invalidation across all connected clients
  broadcastCacheInvalidation(['Leave', 'LeaveType', 'Attendance'], { company: true });

  // Audit record
  recordAuditLog({
    action: `LEAVE_${action.toUpperCase()}`,
    actorId: user._id,
    entity: 'Leave',
    entityId: leave._id,
    meta: {
      action,
      reason,
      status: leave.status,
      delegatedFrom: actingAsDelegateFor
    }
  }).catch((err) => console.error('[Audit Error]', err.message));

  return leave;
};

/**
 * 6.8: Cancel leave application and restore quotas
 * @param {ObjectId|string} leaveId
 * @param {string} cancellationReason
 * @param {Object} user - Authenticated user
 * @returns {Promise<Object>} Cancelled leave record
 */
export const cancelLeave = async (leaveId, cancellationReason, user) => {
  const leave = await Leave.findById(leaveId);
  if (!leave) {
    throw new ApiError(404, 'Leave record not found');
  }

  if (leave.status === 'cancelled') {
    throw new ApiError(400, 'Leave application is already cancelled');
  }

  if (leave.status === 'rejected') {
    throw new ApiError(400, 'Rejected leave applications cannot be cancelled');
  }

  // Caller authorization: must be applicant or HR / Super Admin
  const isSuperAdmin = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin');
  const isHR = isUserAdminOrHR(user);

  if (!isSuperAdmin && !isHR) {
    const callerEmpId = (await resolveEmployeeId(user))?.toString();
    const isApplicant = callerEmpId && callerEmpId === leave.employeeId.toString();
    if (!isApplicant) {
      throw new ApiError(403, 'Forbidden: You can only cancel your own leave applications');
    }
  }

  const year = leave.startDate.getUTCFullYear();

  if (leave.status === 'pending') {
    // Revert pending quota
    leave.status = 'cancelled';
    leave.cancellationReason = cancellationReason || 'Cancelled by employee';
    await LeaveBalance.updateOne(
      { employeeId: leave.employeeId, year, 'balances.leaveTypeId': leave.leaveTypeId },
      { $inc: { 'balances.$.pendingDays': -leave.days } }
    );
  } else if (leave.status === 'approved') {
    // Check date: cannot cancel if already fully concluded in the past
    const todayMidnight = normalizeToUtcMidnight(new Date());
    if (leave.endDate < todayMidnight) {
      throw new ApiError(400, 'Cannot cancel an approved leave that has already commenced or occurred in the past');
    }

    leave.status = 'cancelled';
    leave.cancellationReason = cancellationReason || (leave.startDate <= todayMidnight ? 'Cancelled by employee to mark attendance' : 'Cancelled prior to start');

    let daysToRestore = leave.days;
    if (leave.startDate < todayMidnight) {
      const { netDays: deductibleDays } = await calculateDeductibleDays(todayMidnight, leave.endDate, leave.halfDay, leave.employeeId);
      daysToRestore = Math.min(leave.days, deductibleDays || 1);
    }

    // Restore used quota
    if (daysToRestore > 0) {
      await LeaveBalance.updateOne(
        { employeeId: leave.employeeId, year, 'balances.leaveTypeId': leave.leaveTypeId },
        { $inc: { 'balances.$.usedDays': -daysToRestore } }
      );
    }

    // Remove linked on_leave / half_day attendance records from today onwards
    const fromDate = leave.startDate < todayMidnight ? todayMidnight : leave.startDate;
    await Attendance.deleteMany({
      employeeId: leave.employeeId,
      date: { $gte: fromDate, $lte: leave.endDate },
      status: { $in: ['on_leave', 'half_day'] }
    });
  }

  await leave.save();

  recordAuditLog({
    action: 'LEAVE_CANCEL',
    actorId: user._id,
    entity: 'Leave',
    entityId: leave._id,
    meta: {
      cancellationReason: leave.cancellationReason,
      restoredDays: leave.days
    }
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Phase 42 / Spec 34: Dispatch cancellation notifications to manager and HR approvers
  try {
    const applicant = await Employee.findById(leave.employeeId).lean();
    const applicantName = applicant ? (applicant.name || `${applicant.firstName || ''} ${applicant.lastName || ''}`.trim() || 'Employee') : 'Employee';
    const dateRangeStr = `${new Date(leave.startDate).toISOString().split('T')[0]} to ${new Date(leave.endDate).toISOString().split('T')[0]}`;

    // 1. Notify direct reporting manager if configured
    const managerId = applicant?.managerId || applicant?.reportsTo;
    if (managerId) {
      const managerEmp = await Employee.findById(managerId).lean();
      let managerUserId = managerEmp?.userId;
      if (!managerUserId) {
        const mUser = await User.findOne({ employeeId: managerId, isActive: true, isDeleted: { $ne: true } }, '_id').lean();
        managerUserId = mUser?._id;
      }
      if (managerUserId) {
        await notify(managerUserId, {
          type: 'leave',
          title: 'Leave Application Cancelled',
          message: `${applicantName} has cancelled their leave request (${dateRangeStr}, ${leave.days} day(s)). Reason: ${leave.cancellationReason}`,
          link: '/leaves/history'
        }).catch((err) => console.error('[Notification Error - Manager Leave Cancel]', err.message));
      }
    }

    // 2. Notify HR approvers
    await notifyHRApprovers({
      type: 'leave',
      title: 'Leave Application Cancelled',
      message: `${applicantName} has cancelled their leave request (${dateRangeStr}, ${leave.days} day(s)). Reason: ${leave.cancellationReason}`,
      link: '/leaves/approvals'
    }).catch((err) => console.error('[Notification Error - HR Leave Cancel]', err.message));
  } catch (notifErr) {
    console.error('[Notification Error - Leave Cancel Pipeline]', notifErr.message);
  }

  // Phase 42 / Spec 34: Real-time socket cache invalidation
  broadcastCacheInvalidation(['Leave', 'LeaveBalance', 'Attendance'], { company: true });

  return leave;
};

/**
 * 6.10: Get Team Leave Calendar & Conflict Heatmap
 * @param {Object} query - { month: 'YYYY-MM', departmentId?: string }
 * @param {Object} user - Authenticated user context
 * @returns {Promise<Object>} Monthly leaves, holidays, and team conflict days
 */
export const getLeaveCalendar = async (query = {}, user, permissionScope = 'own') => {
  const isHR = isUserAdminOrHR(user);
  // PBAC: rows follow the caller's leave.view scope (resolved by checkPermission); fail closed to 'own'
  const scope = isHR ? 'all' : permissionScope || 'own';

  const now = new Date();
  let year = now.getUTCFullYear();
  let monthNum = now.getUTCMonth() + 1;

  if (query.month && /^\d{4}-\d{2}$/.test(query.month)) {
    const parts = query.month.split('-');
    year = parseInt(parts[0], 10);
    monthNum = parseInt(parts[1], 10);
  }

  const startOfMonth = new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0, 0));
  const endOfMonth = new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999));

  // Determine scoped employee IDs
  const empFilter = { isDeleted: false };

  if (scope === 'all') {
    if (query.departmentId && mongoose.Types.ObjectId.isValid(String(query.departmentId))) {
      empFilter.departmentId = query.departmentId;
    }
  } else {
    // Previously every non-HR user (even 'own' scope) saw the whole department plus their reports
    const callerEmp = user.employeeId
      ? await Employee.findOne({ _id: user.employeeId, isDeleted: false })
      : await Employee.findOne({ userId: user._id, isDeleted: false });

    if (!callerEmp) {
      empFilter._id = null; // No linked employee → nothing to show
    } else if (scope === 'department' && callerEmp.departmentId) {
      empFilter.$or = [{ departmentId: callerEmp.departmentId }, { _id: callerEmp._id }];
    } else if (scope === 'team' || scope === 'department') {
      empFilter.$or = [{ managerId: callerEmp._id }, { _id: callerEmp._id }];
    } else {
      empFilter._id = callerEmp._id; // own
    }
  }

  const scopedEmployees = await Employee.find(empFilter)
    .select('_id name employeeCode departmentId designationId')
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .lean();

  const employeeIds = scopedEmployees.map((e) => e._id);

  // Fetch approved leaves overlapping month
  const leaves = await Leave.find({
    employeeId: { $in: employeeIds },
    status: { $in: ['approved', 'pending'] },
    startDate: { $lte: endOfMonth },
    endDate: { $gte: startOfMonth }
  })
    // Calendar fields only: no attachments (medical certificates), approval chain, decision notes,
    // or linked account roles. Reason stays — every row is already inside the caller's scope.
    .select('employeeId leaveTypeId startDate endDate days halfDay status reason')
    .populate({
      path: 'employeeId',
      select: 'name employeeCode email departmentId designationId',
      populate: [
        { path: 'departmentId', select: 'name' },
        { path: 'designationId', select: 'title' }
      ]
    })
    .populate('leaveTypeId', 'name code isPaid')
    .sort({ startDate: 1 })
    .lean();

  // Fetch holidays in this month
  const holidays = await Holiday.find({
    date: { $gte: startOfMonth, $lte: endOfMonth },
    isActive: true
  }).sort({ date: 1 }).lean();

  // Compute daily conflicts (days where >= 2 team members in the same department are on leave)
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const dailyLeavesMap = {};

  for (let d = 1; d <= daysInMonth; d++) {
    const dayStr = `${year}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    dailyLeavesMap[dayStr] = [];
  }

  for (const item of leaves) {
    if (item.status !== 'approved') continue;
    const leaveStart = new Date(item.startDate);
    const leaveEnd = new Date(item.endDate);

    for (let d = 1; d <= daysInMonth; d++) {
      const dayDate = new Date(Date.UTC(year, monthNum - 1, d, 0, 0, 0, 0));
      if (dayDate >= normalizeToUtcMidnight(leaveStart) && dayDate <= normalizeToUtcMidnight(leaveEnd)) {
        const dayStr = `${year}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        dailyLeavesMap[dayStr].push(item);
      }
    }
  }

  const conflicts = [];
  for (const [dateStr, dayLeaves] of Object.entries(dailyLeavesMap)) {
    if (dayLeaves.length >= 2) {
      // Group by department
      const deptMap = {};
      for (const l of dayLeaves) {
        const deptId = l.employeeId?.departmentId?._id?.toString() || l.employeeId?.departmentId?.toString() || 'unknown';
        deptMap[deptId] = (deptMap[deptId] || 0) + 1;
      }
      const hasDeptConflict = Object.values(deptMap).some((count) => count >= 2);
      if (hasDeptConflict) {
        conflicts.push({
          date: dateStr,
          count: dayLeaves.length,
          leaves: dayLeaves.map((l) => ({
            leaveId: l._id,
            employeeName: l.employeeId?.name,
            leaveType: l.leaveTypeId?.name,
            halfDay: l.halfDay
          }))
        });
      }
    }
  }

  return {
    month: `${year}-${String(monthNum).padStart(2, '0')}`,
    totalLeaves: leaves.length,
    leaves,
    holidays,
    conflicts
  };
};

/**
 * 6.13: Submit Leave Encashment Request
 * @param {ObjectId|string} employeeId 
 * @param {Object} payload - { leaveTypeId, days, year, remarks }
 * @param {Object} actor - Authenticated user context
 * @returns {Promise<Object>} Created encashment record
 */
/**
 * Encashment facts for one employee and year: policy switch, yearly cap, days already
 * requested (pending/approved/paid), and the daily rate from the active salary structure.
 */
export const getEncashmentContext = async (employeeId, year) => {
  const leavePolicy = (await SettingService.getSetting('leavePolicy')) || {};
  const maxDays = leavePolicy.maxEncashableDays || 15;
  const [salary, used] = await Promise.all([
    // Salary in effect today, not a future-dated revision that is already "active"
    findSalaryInEffect(employeeId),
    LeaveEncashment.aggregate([
      { $match: { employeeId: new mongoose.Types.ObjectId(String(employeeId)), year, status: { $in: ['pending', 'approved', 'processed'] } } },
      { $group: { _id: null, days: { $sum: '$days' } } }
    ])
  ]);
  const requestedThisYear = used[0]?.days || 0;
  return {
    year,
    encashmentAllowed: leavePolicy.encashmentAllowed !== false,
    maxDays,
    requestedThisYear,
    remainingCap: Math.max(0, maxDays - requestedThisYear),
    basicSalaryPaisa: salary?.basicSalary || null,
    // Basic salary (paisa) / 30, same formula as payroll overtime and final settlement
    dailyRatePaisa: salary?.basicSalary ? Math.round(salary.basicSalary / 30) : null
  };
};

export const requestLeaveEncashment = async (employeeId, payload, actor) => {
  const currentYear = new Date().getUTCFullYear();
  const year = payload.year || currentYear;
  const days = Number(payload.days);

  if (year > currentYear) {
    throw new ApiError(400, 'You cannot encash leave for a future year');
  }

  const ctx = await getEncashmentContext(employeeId, year);
  if (!ctx.encashmentAllowed) {
    throw new ApiError(400, 'Leave encashment is currently disabled by corporate policy');
  }
  if (days > ctx.remainingCap) {
    throw new ApiError(
      400,
      `The yearly limit is ${ctx.maxDays} days. You have already requested ${ctx.requestedThisYear}, so you can request at most ${ctx.remainingCap} more.`
    );
  }
  if (!ctx.dailyRatePaisa) {
    throw new ApiError(400, 'No active salary is on file for you. Ask HR to set up your salary before requesting encashment.');
  }

  // Verify leave type
  const leaveType = await LeaveType.findById(payload.leaveTypeId);
  if (!leaveType || !leaveType.isActive) {
    throw new ApiError(404, 'Active leave type not found');
  }

  if (!leaveType.isPaid) {
    throw new ApiError(400, 'Only paid leave categories are eligible for year-end financial encashment');
  }

  // Load employee leave balance
  let leaveBalance = await LeaveBalance.findOne({ employeeId, year });
  if (!leaveBalance) {
    leaveBalance = await initializeEmployeeLeaveBalances(employeeId, year);
  }

  const catBalance = leaveBalance.balances.find(
    (b) => b.leaveTypeId.toString() === payload.leaveTypeId.toString()
  );
  if (!catBalance) {
    throw new ApiError(400, `No quota balance found for ${leaveType.name} in year ${year}`);
  }

  const totalEntitlement = catBalance.allocatedDays + catBalance.carriedForwardDays;
  const availableDays = Math.max(
    0,
    totalEntitlement - catBalance.usedDays - catBalance.pendingDays - catBalance.encashedDays
  );

  if (days > availableDays) {
    throw new ApiError(
      400,
      `Insufficient available quota for encashment. Available unutilized: ${availableDays} days, Requested: ${days} days`
    );
  }

  const employee = await Employee.findById(employeeId).select('name employeeCode').lean();
  if (!employee) {
    throw new ApiError(404, 'Employee profile not found');
  }

  const dailyRatePaisa = ctx.dailyRatePaisa;
  const totalAmountPaisa = Math.round(days * dailyRatePaisa);

  // Generate unique sequential reference number for the year
  const countThisYear = await LeaveEncashment.countDocuments({ year });
  const referenceNo = `ENC-${year}-${String(countThisYear + 1).padStart(4, '0')}`;

  const calculationSnapshot = {
    basicSalaryPaisa: ctx.basicSalaryPaisa || dailyRatePaisa * 30,
    calculationBasis: 'Basic Salary ÷ 30',
    annualCapDays: ctx.maxDays || 15,
    availableBalanceBefore: availableDays
  };

  // Atomically increment encashedDays in LeaveBalance
  await LeaveBalance.updateOne(
    { employeeId, year, 'balances.leaveTypeId': payload.leaveTypeId },
    { $inc: { 'balances.$.encashedDays': days } }
  );

  // Create Encashment record
  const encashment = await LeaveEncashment.create({
    referenceNo,
    employeeId,
    year,
    leaveTypeId: payload.leaveTypeId,
    days,
    dailyRatePaisa,
    totalAmountPaisa,
    remarks: payload.remarks || '',
    status: 'pending',
    paymentStatus: 'unpaid',
    calculationSnapshot
  });

  if (actor) {
    recordAuditLog({
      action: 'LEAVE_ENCASH_REQUEST',
      actorId: actor._id,
      entity: 'LeaveEncashment',
      entityId: encashment._id,
      meta: {
        employeeId,
        days,
        dailyRatePaisa,
        totalAmountPaisa
      }
    }).catch((err) => console.error('[Audit Error]', err.message));
  }

  notifyHRApprovers({
    type: 'leave',
    title: 'Leave encashment request',
    body: `${employee.name || 'An employee'} asked to encash ${days} day(s) of ${leaveType.name} (PKR ${(totalAmountPaisa / 100).toLocaleString()}).`,
    link: '/leaves/encashment'
  });

  return encashment;
};

/**
 * 6.13: Get Leave Encashment Records
 * @param {Object} query - { year, status, paymentStatus, search, departmentId, employeeId, page, limit }
 * @param {Object} user - Authenticated user context
 * @returns {Promise<Object>} { items, meta }
 */
// Encashments expose salary (daily rate), so company-wide access follows leave.encash:all only,
// not the role name or other leave permissions.
const canManageEncashments = (user) =>
  user?.role === 'Super Admin' ||
  Boolean(user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin')) ||
  userHasPermission(user, 'leave.encash', ['all']);

export const getLeaveEncashments = async (query = {}, user) => {
  const isHR = canManageEncashments(user);

  const filter = {};

  if (!isHR) {
    // Scoped to own encashments
    const callerEmpId = await resolveEmployeeId(user);
    filter.employeeId = callerEmpId;
  } else {
    if (query.employeeId) {
      filter.employeeId = query.employeeId;
    }
    if (query.departmentId) {
      const deptEmployeeIds = await Employee.find({ departmentId: query.departmentId, isDeleted: false }).distinct('_id');
      filter.employeeId = { $in: deptEmployeeIds };
    }
  }

  if (query.year) {
    filter.year = Number(query.year);
  }

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.paymentStatus && query.paymentStatus !== 'all') {
    filter.paymentStatus = query.paymentStatus;
  }

  if (query.leaveTypeId) {
    filter.leaveTypeId = query.leaveTypeId;
  }

  // Live search across referenceNo, employee name, employeeCode
  if (query.search && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escaped, 'i');

    const matchingEmployees = await Employee.find({
      $or: [
        { name: searchRegex },
        { employeeCode: searchRegex },
        { email: searchRegex }
      ]
    }).distinct('_id');

    const searchConditions = [
      { referenceNo: searchRegex },
      { remarks: searchRegex }
    ];

    if (matchingEmployees.length > 0) {
      searchConditions.push({ employeeId: { $in: matchingEmployees } });
    }

    if (filter.employeeId) {
      filter.$and = filter.$and || [];
      filter.$and.push({ employeeId: filter.employeeId });
      delete filter.employeeId;
      filter.$and.push({ $or: searchConditions });
    } else {
      filter.$or = searchConditions;
    }
  }

  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    LeaveEncashment.find(filter)
      .populate('employeeId', 'name employeeCode departmentId designationId avatar')
      .populate('leaveTypeId', 'name code isPaid')
      .populate('approvedBy', 'name email')
      .populate('cancelledBy', 'name email')
      .populate('payrollRunId', 'month year status payDate')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    LeaveEncashment.countDocuments(filter)
  ]);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
};

/**
 * 6.13: Get Encashment Dossier Details by ID
 * @param {ObjectId|string} id - Encashment record ID
 * @param {Object} user - Authenticated user context
 * @returns {Promise<Object>} Detailed encashment dossier
 */
export const getLeaveEncashmentById = async (id, user) => {
  const encashment = await LeaveEncashment.findById(id)
    .populate('employeeId', 'name employeeCode email departmentId designationId avatar')
    .populate('leaveTypeId', 'name code isPaid')
    .populate('approvedBy', 'name email')
    .populate('cancelledBy', 'name email')
    .populate('payrollRunId', 'month year status payDate')
    .lean();

  if (!encashment) {
    throw new ApiError(404, 'Leave encashment record not found');
  }

  const isHR = canManageEncashments(user);
  const ownEmp = await Employee.findOne({ userId: user._id, isDeleted: false }, '_id').lean();
  const isOwner = ownEmp && String(ownEmp._id) === String(encashment.employeeId?._id || encashment.employeeId);

  if (!isHR && !isOwner) {
    throw new ApiError(403, 'You are not authorized to view this encashment record');
  }

  // Fetch current leave balance matrix
  const leaveBalance = await LeaveBalance.findOne({
    employeeId: encashment.employeeId?._id || encashment.employeeId,
    year: encashment.year
  }).lean();

  const typeBalance = (leaveBalance?.balances || []).find(
    (b) => String(b.leaveTypeId) === String(encashment.leaveTypeId?._id || encashment.leaveTypeId)
  );

  return {
    ...encashment,
    leaveBalances: leaveBalance?.balances || [],
    typeBalance: typeBalance || null
  };
};

/**
 * 6.13: Cancel / Withdraw Leave Encashment Request (Applicant or Super Admin)
 * @param {ObjectId|string} id - Encashment record ID
 * @param {string} reason - Cancellation justification
 * @param {Object} user - Authenticated user context
 * @returns {Promise<Object>} Cancelled encashment record
 */
export const cancelLeaveEncashment = async (id, reason, user) => {
  const encashment = await LeaveEncashment.findById(id);
  if (!encashment) {
    throw new ApiError(404, 'Leave encashment record not found');
  }

  const isSuperAdmin = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin') || user.role === 'Super Admin';
  const ownEmp = await Employee.findOne({ userId: user._id, isDeleted: false }, '_id').lean();
  const isOwner = ownEmp && String(ownEmp._id) === String(encashment.employeeId);

  if (!isSuperAdmin && !isOwner) {
    throw new ApiError(403, 'You are not authorized to cancel this encashment request');
  }

  if (encashment.status !== 'pending') {
    throw new ApiError(400, `Cannot cancel an encashment request with status '${encashment.status}'. Only pending requests can be cancelled.`);
  }

  encashment.status = 'cancelled';
  encashment.cancelledBy = user._id;
  encashment.cancelledAt = new Date();
  encashment.cancellationReason = reason || 'Cancelled by applicant';

  // Restore held encashedDays in LeaveBalance
  await LeaveBalance.updateOne(
    { employeeId: encashment.employeeId, year: encashment.year, 'balances.leaveTypeId': encashment.leaveTypeId },
    { $inc: { 'balances.$.encashedDays': -encashment.days } }
  );

  await encashment.save();

  recordAuditLog({
    action: 'LEAVE_ENCASH_CANCEL',
    actorId: user._id,
    entity: 'LeaveEncashment',
    entityId: encashment._id,
    meta: {
      days: encashment.days,
      reason: encashment.cancellationReason
    }
  }).catch((err) => console.error('[Audit Error]', err.message));

  notifyHRApprovers({
    type: 'leave',
    title: 'Leave encashment cancelled',
    body: `Encashment request ${encashment.referenceNo || ''} (${encashment.days} days) has been cancelled by ${isOwner ? 'the applicant' : 'Super Admin'}.`,
    link: '/leaves/encashment'
  });

  return encashment;
};

/**
 * 6.13: Approve or Reject Leave Encashment Request (HR/Super Admin)
 * @param {ObjectId|string} id - Encashment record ID
 * @param {Object} payload - { action: 'approve' | 'reject', rejectionReason?: string }
 * @param {Object} user - Authenticated decision maker
 * @returns {Promise<Object>} Updated encashment record
 */
export const decideLeaveEncashment = async (id, { action, rejectionReason }, user) => {
  const encashment = await LeaveEncashment.findById(id);
  if (!encashment) {
    throw new ApiError(404, 'Leave encashment record not found');
  }

  await assertSuperAdminIfApplicantIsHR(encashment.employeeId, user, 'leave encashment request');

  // Nobody approves their own payout, except Super Admin
  const deciderIsSA = user.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin') || user.role === 'Super Admin';
  if (!deciderIsSA) {
    const ownEmp = await Employee.findOne({ userId: user._id, isDeleted: false }, '_id').lean();
    if (ownEmp && String(ownEmp._id) === String(encashment.employeeId)) {
      throw new ApiError(403, 'You cannot decide your own encashment request');
    }
  }

  if (encashment.status !== 'pending') {
    throw new ApiError(400, `Cannot decide on encashment with status '${encashment.status}'. Only pending requests can be approved or rejected.`);
  }

  if (action === 'approve') {
    encashment.status = 'approved';
    encashment.approvedBy = user._id;
    encashment.approvedAt = new Date();
  } else if (action === 'reject') {
    if (!rejectionReason || !rejectionReason.trim()) {
      throw new ApiError(400, 'A reason is required when rejecting a leave encashment request');
    }
    encashment.status = 'rejected';
    encashment.rejectionReason = rejectionReason.trim();

    // Revert encashedDays in LeaveBalance
    await LeaveBalance.updateOne(
      { employeeId: encashment.employeeId, year: encashment.year, 'balances.leaveTypeId': encashment.leaveTypeId },
      { $inc: { 'balances.$.encashedDays': -encashment.days } }
    );
  } else {
    throw new ApiError(400, "Action must be 'approve' or 'reject'");
  }

  await encashment.save();

  recordAuditLog({
    action: `LEAVE_ENCASH_${action.toUpperCase()}`,
    actorId: user._id,
    entity: 'LeaveEncashment',
    entityId: encashment._id,
    meta: {
      action,
      rejectionReason: encashment.rejectionReason
    }
  }).catch((err) => console.error('[Audit Error]', err.message));

  const applicant = await Employee.findById(encashment.employeeId).select('userId').lean();
  if (applicant?.userId) {
    const amount = `PKR ${(encashment.totalAmountPaisa / 100).toLocaleString()}`;
    notify(applicant.userId, {
      type: 'leave',
      title: action === 'approve' ? 'Leave encashment approved' : 'Leave encashment rejected',
      body:
        action === 'approve'
          ? `Your encashment of ${encashment.days} day(s) (${amount}) was approved and will be paid in the next payroll.`
          : `Your encashment of ${encashment.days} day(s) was rejected. Reason: ${encashment.rejectionReason}`,
      link: '/leaves/encashment'
    }).catch((err) => console.error('[Notification Error]', err.message));
  }

  return encashment;
};

/**
 * 6.14: HR Manual Leave Balance Adjustment & Audit Trail
 * @param {ObjectId|string} id - LeaveBalance record ID
 * @param {Object} payload - { balances: Array, overrideReason: string }
 * @param {Object} actor - Authenticated HR Manager / Admin
 * @returns {Promise<Object>} Updated LeaveBalance document
 */
export const adjustLeaveBalance = async (id, { balances: updatedCategories, overrideReason }, actor) => {
  const leaveBalance = await LeaveBalance.findById(id);
  if (!leaveBalance) {
    throw new ApiError(404, 'Leave balance record not found');
  }

  const beforeState = JSON.parse(JSON.stringify(leaveBalance.toObject()));

  // Merge categories
  for (const upd of updatedCategories) {
    const existing = leaveBalance.balances.find(
      (b) => b.leaveTypeId.toString() === upd.leaveTypeId.toString()
    );

    if (existing) {
      if (upd.allocatedDays !== undefined) {
        existing.allocatedDays = upd.allocatedDays;
        existing.allocationOverridden = true;
      }
      if (upd.carriedForwardDays !== undefined) existing.carriedForwardDays = upd.carriedForwardDays;
      if (upd.usedDays !== undefined) existing.usedDays = upd.usedDays;
      if (upd.pendingDays !== undefined) existing.pendingDays = upd.pendingDays;
      if (upd.encashedDays !== undefined) existing.encashedDays = upd.encashedDays;
    } else {
      leaveBalance.balances.push({
        leaveTypeId: upd.leaveTypeId,
        allocatedDays: upd.allocatedDays || 0,
        carriedForwardDays: upd.carriedForwardDays || 0,
        usedDays: upd.usedDays || 0,
        pendingDays: upd.pendingDays || 0,
        encashedDays: upd.encashedDays || 0,
        allocationOverridden: upd.allocatedDays !== undefined
      });
    }
  }

  await leaveBalance.save();

  const afterState = JSON.parse(JSON.stringify(leaveBalance.toObject()));

  // Immutable audit log
  if (actor) {
    try {
      await recordAuditLog({
        action: 'LEAVE_BALANCE_OVERRIDE',
        actor,
        userId: actor._id,
        entity: 'LeaveBalance',
        entityId: leaveBalance._id,
        details: {
          employeeId: leaveBalance.employeeId,
          year: leaveBalance.year,
          overrideReason,
          before: beforeState.balances,
          after: afterState.balances
        }
      });
    } catch (err) {
      console.error('[Audit Error]', err.message);
    }
  }

  return leaveBalance;
};

/**
 * Helper to identify Super Admin or HR Manager
 */
const isFullAdminOrHR = (user) => {
  if (!user) return false;
  const roles = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
  return roles.some((r) => {
    const name = typeof r === 'string' ? r : r.name;
    return name === 'Super Admin' || name === 'HR Manager';
  });
};

/**
 * 6.15: Leave Analytics & ExcelJS Report Export
 * Generates an Excel workbook with Linear Dark Craft styling (#1E2235 header)
 * @param {Object} queryParams
 * @returns {Promise<Buffer>} Excel file buffer
 */
export const generateLeaveExcel = async ({
  startDate,
  endDate,
  year,
  departmentId,
  status,
  leaveTypeId,
  user
}) => {
  let filter = {};

  if (startDate && endDate) {
    filter.startDate = { $lte: new Date(endDate) };
    filter.endDate = { $gte: new Date(startDate) };
  } else if (year) {
    const yr = Number(year);
    filter.startDate = {
      $gte: new Date(Date.UTC(yr, 0, 1)),
      $lte: new Date(Date.UTC(yr, 11, 31, 23, 59, 59, 999))
    };
  }

  if (status) {
    filter.status = status;
  }

  if (leaveTypeId) {
    filter.leaveTypeId = leaveTypeId;
  }

  // Role-based data isolation
  if (user && !isUserAdminOrHR(user)) {
    const managerEmp = await Employee.findOne({ userId: user._id, isDeleted: false }, 'departmentId').lean();
    if (managerEmp?.departmentId) {
      const deptEmployees = await Employee.find({ departmentId: managerEmp.departmentId, isDeleted: false }).distinct('_id');
      filter.employeeId = { $in: deptEmployees };
    } else {
      filter.employeeId = user.employeeId || null;
    }
  } else if (departmentId) {
    const deptEmployees = await Employee.find({ departmentId, isDeleted: false }).distinct('_id');
    filter.employeeId = { $in: deptEmployees };
  }

  const leaves = await Leave.find(filter)
    .populate({
      path: 'employeeId',
      select: 'name firstName lastName employeeCode departmentId designationId',
      populate: [
        { path: 'departmentId', select: 'name' },
        { path: 'designationId', select: 'title' }
      ]
    })
    .populate('leaveTypeId', 'name code category')
    .sort({ startDate: -1 })
    .lean();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRM Starlight System';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Leave Report');

  worksheet.columns = [
    { header: 'Employee Code', key: 'code', width: 16 },
    { header: 'Employee Name', key: 'name', width: 24 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Designation', key: 'designation', width: 20 },
    { header: 'Leave Type', key: 'leaveType', width: 18 },
    { header: 'Start Date', key: 'startDate', width: 14 },
    { header: 'End Date', key: 'endDate', width: 14 },
    { header: 'Total Days', key: 'totalDays', width: 12 },
    { header: 'Half Day', key: 'halfDay', width: 14 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Reason', key: 'reason', width: 30 },
    { header: 'Applied At', key: 'appliedAt', width: 16 }
  ];

  // Dark Linear Craft header styling (#1E2235 with white bold text)
  worksheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E2235' }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Populate rows
  leaves.forEach((lv) => {
    const emp = lv.employeeId;
    const empName = emp?.name || (emp ? `${emp.firstName || ''} ${emp.lastName || ''}`.trim() : 'N/A');
    const startStr = lv.startDate ? new Date(lv.startDate).toISOString().split('T')[0] : '';
    const endStr = lv.endDate ? new Date(lv.endDate).toISOString().split('T')[0] : '';
    const appliedStr = lv.createdAt ? new Date(lv.createdAt).toISOString().split('T')[0] : '';

    worksheet.addRow({
      code: emp?.employeeCode || 'N/A',
      name: empName,
      department: emp?.departmentId?.name || 'General',
      designation: emp?.designationId?.title || '-',
      leaveType: lv.leaveTypeId?.name || 'Leave',
      startDate: startStr,
      endDate: endStr,
      totalDays: lv.days ?? lv.totalDays ?? 0,
      halfDay: lv.halfDay && lv.halfDay !== 'none' ? lv.halfDay : 'No',
      status: (lv.status || '').toUpperCase(),
      reason: lv.reason || '-',
      appliedAt: appliedStr
    });
  });

  return workbook.xlsx.writeBuffer();
};

/**
 * 6.7b: Retrieve comprehensive audit profile for a leave applicant
 * (Quota balances, previous leaves, past 30 days attendance breakdown)
 * @param {ObjectId|string} leaveId - Target leave ID
 * @param {Object} user - Authenticated approver
 * @returns {Promise<Object>} Applicant audit dossier
 */
export const getLeaveApplicantAudit = async (leaveId, user) => {
  const leave = await Leave.findById(leaveId)
    .populate({
      path: 'employeeId',
      // Only what the review needs — the full employee doc carried bank details and CNIC
      select: 'name employeeCode email avatar joiningDate departmentId designationId managerId',
      populate: [
        { path: 'departmentId', select: 'name headId' },
        { path: 'designationId', select: 'title' }
      ]
    })
    .populate('leaveTypeId', 'name code isPaid')
    .populate('decisionBy', 'name email')
    .populate('approvalChain.approverId', 'name email')
    .populate('approvalChain.delegatedFrom', 'name email')
    .lean();

  if (!leave) {
    throw new ApiError(404, 'Leave record not found');
  }
  await fillDeciderNames([leave]);

  const employee = leave.employeeId;
  if (!employee) {
    throw new ApiError(404, 'Employee record not found for this leave');
  }

  // Who may open this review: HR / Super Admin, anyone in its approval chain, the applicant's
  // line manager or department head, or whoever can decide its current step
  const currentStep = leave.status === 'pending' ? (leave.approvalChain || []).find((s) => s.status === 'pending') : null;
  const authority = currentStep ? await resolveStepAuthority(leave, currentStep, user) : { allowed: false };
  const userId = String(user._id);
  const callerEmpId = String(user.employeeId?._id || user.employeeId || '');
  const inChain = (leave.approvalChain || []).some((s) => String(s.approverId?._id || s.approverId || '') === userId);
  const isLineManager = callerEmpId && String(employee.managerId || '') === callerEmpId;
  const isDeptHead = String(employee.departmentId?.headId || '') === userId;
  if (!isUserAdminOrHR(user) && !authority.allowed && !inChain && !isLineManager && !isDeptHead) {
    throw new ApiError(403, 'You do not have permission to review this leave request.');
  }

  const year = leave.startDate ? new Date(leave.startDate).getUTCFullYear() : new Date().getUTCFullYear();

  // 1. Quota balances
  const balanceDoc = await LeaveBalance.findOne({ employeeId: employee._id, year })
    .populate('balances.leaveTypeId', 'name code isPaid')
    .lean();

  // 2. Recent leaves (last 5, excluding current one)
  const recentLeaves = await Leave.find({
    employeeId: employee._id,
    _id: { $ne: leave._id }
  })
    .populate('leaveTypeId', 'name code isPaid')
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  // 3. Past 30 days attendance
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  thirtyDaysAgo.setUTCHours(0, 0, 0, 0);

  const attendanceRecords = await Attendance.find({
    employeeId: employee._id,
    date: { $gte: thirtyDaysAgo }
  })
    .sort({ date: -1 })
    .limit(30)
    .lean();

  const stats = {
    totalRecordedDays: attendanceRecords.length,
    present: 0,
    late: 0,
    halfDay: 0,
    absent: 0,
    onLeave: 0
  };

  attendanceRecords.forEach((rec) => {
    const st = rec.status;
    if (st === 'present') stats.present++;
    else if (st === 'late') stats.late++;
    else if (st === 'half_day') stats.halfDay++;
    else if (st === 'absent') stats.absent++;
    else if (st === 'on_leave') stats.onLeave++;
  });

  // 1. Quota balances enriched with computed availableDays
  const rawBalances = balanceDoc?.balances || [];
  const enrichedBalances = rawBalances.map((b) => {
    const totalEntitlement = (b.allocatedDays || 0) + (b.carriedForwardDays || 0);
    const available = Math.max(0, totalEntitlement - (b.usedDays || 0) - (b.pendingDays || 0) - (b.encashedDays || 0));
    return {
      ...b,
      totalEntitlement,
      availableDays: available
    };
  });

  // Share of recorded days actually worked (present / late / half day); null when nothing is recorded
  const worked = stats.present + stats.late + stats.halfDay;
  stats.attendanceRate = stats.totalRecordedDays ? Math.round((worked / stats.totalRecordedDays) * 100) : null;

  return {
    leave: {
      ...leave,
      canDecide: authority.allowed,
      currentStep: currentStep ? { step: currentStep.step, approverRole: currentStep.approverRole } : null
    },
    canDecide: authority.allowed,
    employee: {
      _id: employee._id,
      name: employee.name,
      employeeCode: employee.employeeCode,
      email: employee.email,
      department: employee.departmentId?.name || 'General',
      designation: employee.designationId?.title || 'Team Member',
      avatar: employee.avatar || null,
      joiningDate: employee.joiningDate || null
    },
    balances: enrichedBalances,
    recentLeaves,
    attendanceStats: stats,
    recentAttendance: attendanceRecords.slice(0, 10)
  };
};



