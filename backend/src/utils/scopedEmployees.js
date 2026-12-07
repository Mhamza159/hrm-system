/**
 * @file scopedEmployees.js
 * @description Employee ids a user may see for a permission scope (shared PBAC helper).
 * all -> null (no restriction); department/team -> own department, departments they head,
 * and direct reports; own (or anything else) -> just themselves.
 */

import { Employee } from '../models/employee.model.js';
import { Department } from '../models/department.model.js';

/** @returns {Promise<null|import('mongoose').Types.ObjectId[]>} */
export const scopedEmployeeIds = async (user, scope) => {
  if (scope === 'all') return null;
  const me = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id departmentId').lean();
  if (!me) return [];
  if (scope !== 'department' && scope !== 'team') return [me._id];
  const headed = await Department.find({ headId: user._id }).distinct('_id');
  const depts = [me.departmentId, ...headed].filter(Boolean);
  return Employee.find({ isDeleted: false, $or: [{ departmentId: { $in: depts } }, { managerId: me._id }, { _id: me._id }] }).distinct('_id');
};
