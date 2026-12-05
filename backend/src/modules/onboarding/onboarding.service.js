/**
 * @file onboarding.service.js
 * @description Employee lifecycle (M18): checklist templates, onboarding, resignations,
 * exit clearance, exit interviews, service letters, settlement read-out and the lifecycle overview.
 *
 * Rules
 * - Visibility follows the permission scope resolved by checkPermission (req.permissionScope):
 *   all = everyone; department/team = my department, departments I head and my direct reports;
 *   own = me.
 * - A resignation is decided once, while submitted. Accepting puts the employee in Notice and opens
 *   the exit clearance, with task due dates counted from the official last working day.
 *   The employee may withdraw while it is still submitted.
 * - Terminations and direct Notice changes (employees module) also open the exit clearance.
 * - Clearance is signed off per category; IT and the final sign-off need every asset returned.
 * - Money is not computed here: the payroll final settlement owns it. This module only shows its
 *   status next to live loan, leave and asset figures.
 */

import PDFDocument from 'pdfkit';
import ChecklistTemplate from '../../models/checklistTemplate.model.js';
import Checklist from '../../models/checklist.model.js';
import Resignation from '../../models/resignation.model.js';
import ExitInterview from '../../models/exitInterview.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Department } from '../../models/department.model.js';
import { Role } from '../../models/role.model.js';
import { Asset } from '../../models/asset.model.js';
import { Loan } from '../../models/loan.model.js';
import { LeaveBalance } from '../../models/leaveBalance.model.js';
import '../../models/leaveType.model.js'; // registers LeaveType for balance populate
import { FinalSettlement } from '../../models/finalSettlement.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { emailService } from '../../services/email.service.js';
import { notify } from '../../services/notify.service.js';
import { assertEmployeeAssetClearance, getEmployeeActiveAssets } from '../assets/asset.service.js';
import { SettingService } from '../settings/setting.service.js';
import { assertSuperAdminIfApplicantIsHR } from '../../utils/hrApprovalGuard.js';

const DAY = 86_400_000;
const CATEGORIES = ['it', 'hr', 'department', 'finance', 'admin'];
const ACTIVE = ['pending', 'in_progress'];
const EMP_SELECT = 'name employeeCode email avatar departmentId designationId managerId userId joiningDate status';
const EMP_POPULATE = {
  path: 'employeeId',
  select: EMP_SELECT,
  populate: [
    { path: 'departmentId', select: 'name code' },
    { path: 'designationId', select: 'title' },
    { path: 'managerId', select: 'name employeeCode avatar' }
  ]
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sameId = (a, b) => Boolean(a && b) && String(a._id || a) === String(b._id || b);
const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const fmtDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

const audit = (user, action, resource, resourceId, extra = {}) =>
  recordAuditLog({ actorId: user?._id, action, module: 'onboarding', resource, resourceId, ...extra })
    .catch((err) => console.error('[Audit Error]', err.message));

const tell = (userIds, payload) => {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length) return Promise.resolve();
  return notify(ids, { type: 'onboarding', ...payload }).catch((err) => console.error('[Notify Error]', err.message));
};

const usersWithRole = async (name) => {
  const role = await Role.findOne({ name }).select('_id').lean();
  return role ? User.find({ roles: role._id, isActive: true }).select('_id').lean() : [];
};
const hrUserIds = async () => (await usersWithRole('HR Manager')).map((u) => u._id);

/* ------------------------------------------------------------------ scope */

/**
 * Employee ids the caller may see, or null when unrestricted.
 * @returns {Promise<null|import('mongoose').Types.ObjectId[]>}
 */
export const scopedEmployeeIds = async (user, scope) => {
  if (scope === 'all') return null;
  const me = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id departmentId').lean();
  if (!me) return [];
  if (scope !== 'department' && scope !== 'team') return [me._id];
  const headed = await Department.find({ headId: user._id }).distinct('_id');
  const depts = [me.departmentId, ...headed].filter(Boolean);
  return Employee.find({ isDeleted: false, $or: [{ departmentId: { $in: depts } }, { managerId: me._id }, { _id: me._id }] }).distinct('_id');
};

const assertInScope = async (employeeId, user, scope, what = 'record') => {
  const ids = await scopedEmployeeIds(user, scope);
  if (ids && !ids.some((id) => sameId(id, employeeId))) {
    throw new ApiError(403, `Forbidden: this ${what} is outside your access scope`);
  }
};

/* ------------------------------------------------------- task instantiation */

/** Users who own each assignee role for this employee. IT tasks fall back to HR when no Super Admin is active. */
const resolveOwners = async (employee) => {
  let manager = null;
  if (employee.managerId) {
    manager = (await Employee.findById(employee.managerId).select('userId').lean())?.userId || null;
  }
  if (!manager && employee.departmentId) {
    manager = (await Department.findById(employee.departmentId).select('headId').lean())?.headId || null;
  }
  const [hr] = await usersWithRole('HR Manager');
  const [it] = await usersWithRole('Super Admin');
  return { employee: employee.userId || null, manager, hr: hr?._id || null, it_admin: it?._id || hr?._id || null };
};

const buildTasks = (rawTasks, owners, anchor) =>
  rawTasks.map((t) => ({
    title: t.title,
    description: t.description || '',
    category: t.category || 'hr',
    roleAssignee: t.roleAssignee || 'employee',
    ownerId: owners[t.roleAssignee || 'employee'] || null,
    dueDate: new Date(anchor.getTime() + (Number.isFinite(t.dueDaysOffset) ? t.dueDaysOffset : 0) * DAY),
    completed: false
  }));

/** Recomputes progress and status after any task change. */
const recompute = (checklist) => {
  const total = checklist.tasks.length;
  const done = checklist.tasks.filter((t) => t.completed).length;
  checklist.progressPercent = total ? Math.round((done / total) * 100) : 0;
  if (total && done === total) {
    checklist.status = 'completed';
    checklist.completedDate = checklist.completedDate || new Date();
  } else {
    checklist.status = done > 0 ? 'in_progress' : (checklist.type === 'onboarding' ? 'in_progress' : 'pending');
    checklist.completedDate = null;
  }
};

const pickTemplate = async (type, departmentId, templateId) => {
  if (templateId) {
    const t = await ChecklistTemplate.findOne({ _id: templateId, type, isDeleted: false });
    if (t) return t;
  }
  if (departmentId) {
    const t = await ChecklistTemplate.findOne({ type, departmentId, isActive: true, isDeleted: false }).sort({ updatedAt: -1 });
    if (t) return t;
  }
  return ChecklistTemplate.findOne({ type, departmentId: null, isActive: true, isDeleted: false }).sort({ updatedAt: -1 });
};

const DEFAULT_ONBOARDING = [
  { title: 'Complete employee profile and emergency contacts', description: 'Fill in personal details, emergency contacts and bank info.', category: 'hr', roleAssignee: 'employee', dueDaysOffset: 1 },
  { title: 'Provision workstation and credentials', description: 'Laptop, work email and access permissions.', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
  { title: 'Team orientation', description: 'Meet the manager and team, review current work and expectations.', category: 'department', roleAssignee: 'manager', dueDaysOffset: 3 }
];
const DEFAULT_OFFBOARDING = [
  { title: 'Return laptop, access card and hardware tokens', description: 'Hand company assets back to IT.', category: 'it', roleAssignee: 'it_admin', dueDaysOffset: 0 },
  { title: 'Settle expense claims and advances', description: 'Clear pending expense claims and advance balances.', category: 'finance', roleAssignee: 'hr', dueDaysOffset: 0 },
  { title: 'Project handover and documentation sign-off', description: 'Hand over repositories, credentials and work documents.', category: 'department', roleAssignee: 'manager', dueDaysOffset: -3 },
  { title: 'Exit clearance and final payroll', description: 'Verify asset returns and release service certificates.', category: 'hr', roleAssignee: 'hr', dueDaysOffset: 0 }
];

/* =================================================================== templates */

export const createChecklistTemplate = async ({ templateData, user, ipAddress, userAgent }) => {
  const name = templateData.name.trim();
  if (await ChecklistTemplate.exists({ name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' }, isDeleted: false })) {
    throw new ApiError(409, `Checklist template '${name}' already exists`);
  }
  const template = await ChecklistTemplate.create({ ...templateData, name, createdBy: user._id });
  audit(user, 'onboard.manage', 'ChecklistTemplate', template._id, { after: template.toObject(), ipAddress, userAgent });
  return template;
};

export const getChecklistTemplates = async ({ filters = {} }) => {
  const query = { isDeleted: false };
  if (filters.type) query.type = filters.type;
  if (filters.departmentId) query.departmentId = filters.departmentId;
  if (filters.isActive !== undefined) query.isActive = filters.isActive === 'true' || filters.isActive === true;

  const templates = await ChecklistTemplate.find(query)
    .populate('departmentId', 'name code')
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();
  const usage = await Checklist.aggregate([
    { $match: { isDeleted: false, templateId: { $in: templates.map((t) => t._id) } } },
    { $group: { _id: '$templateId', count: { $sum: 1 }, active: { $sum: { $cond: [{ $in: ['$status', ACTIVE] }, 1, 0] } } } }
  ]);
  const byId = new Map(usage.map((u) => [String(u._id), u]));
  return templates.map((t) => ({ ...t, usageCount: byId.get(String(t._id))?.count || 0, activeUsage: byId.get(String(t._id))?.active || 0 }));
};

export const getChecklistTemplateById = async (id) => {
  const template = await ChecklistTemplate.findOne({ _id: id, isDeleted: false })
    .populate('departmentId', 'name code')
    .populate('createdBy', 'name email');
  if (!template) throw new ApiError(404, 'Checklist template not found');
  return template;
};

export const updateChecklistTemplate = async ({ id, updateData, user, ipAddress, userAgent }) => {
  const template = await ChecklistTemplate.findOne({ _id: id, isDeleted: false });
  if (!template) throw new ApiError(404, 'Checklist template not found');
  const before = template.toObject();

  if (updateData.name && updateData.name.trim().toLowerCase() !== template.name.toLowerCase()) {
    const name = updateData.name.trim();
    if (await ChecklistTemplate.exists({ _id: { $ne: id }, name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' }, isDeleted: false })) {
      throw new ApiError(409, `A checklist template named '${name}' already exists`);
    }
    template.name = name;
  }
  for (const key of ['type', 'departmentId', 'tasks', 'isActive']) {
    if (updateData[key] !== undefined) template[key] = updateData[key];
  }
  await template.save();
  audit(user, 'onboard.manage', 'ChecklistTemplate', template._id, { before, after: template.toObject(), ipAddress, userAgent });
  return template;
};

export const duplicateChecklistTemplate = async ({ id, user }) => {
  const src = await ChecklistTemplate.findOne({ _id: id, isDeleted: false }).lean();
  if (!src) throw new ApiError(404, 'Checklist template not found');
  let name = `${src.name} (copy)`;
  for (let n = 2; await ChecklistTemplate.exists({ name, isDeleted: false }); n += 1) name = `${src.name} (copy ${n})`;
  const copy = await ChecklistTemplate.create({
    name,
    type: src.type,
    departmentId: src.departmentId,
    tasks: src.tasks.map(({ _id, ...t }) => t),
    isActive: false,
    createdBy: user._id
  });
  audit(user, 'onboard.manage', 'ChecklistTemplate', copy._id, { after: { duplicatedFrom: src._id } });
  return copy;
};

export const deleteChecklistTemplate = async ({ id, user, ipAddress, userAgent }) => {
  const template = await ChecklistTemplate.findOne({ _id: id, isDeleted: false });
  if (!template) throw new ApiError(404, 'Checklist template not found');
  template.isDeleted = true;
  await template.save();
  audit(user, 'onboard.manage', 'ChecklistTemplate', template._id, { after: { isDeleted: true }, ipAddress, userAgent });
  return { message: 'Checklist template deleted successfully' };
};

/* ================================================================= onboarding */

export const initOnboardingForEmployee = async ({ employee, templateId }) => {
  const template = await pickTemplate('onboarding', employee.departmentId, templateId);
  const owners = await resolveOwners(employee);
  const startDate = employee.joiningDate ? new Date(employee.joiningDate) : new Date();
  const checklist = await Checklist.create({
    employeeId: employee._id,
    templateId: template?._id || null,
    type: 'onboarding',
    status: 'in_progress',
    startDate,
    progressPercent: 0,
    tasks: buildTasks(template?.tasks?.length ? template.tasks : DEFAULT_ONBOARDING, owners, startDate)
  });
  const others = [owners.manager, owners.hr, owners.it_admin].filter((id) => id && !sameId(id, owners.employee));
  tell(others, { title: 'New onboarding tasks', body: `You have onboarding tasks for ${employee.name}.`, link: '/onboarding/my-tasks' });
  return checklist;
};

/** Adds overdue / next-due facts to a lean checklist. */
const withTaskFacts = (c) => {
  const now = Date.now();
  const open = (c.tasks || []).filter((t) => !t.completed);
  const overdue = open.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now);
  const next = open.filter((t) => t.dueDate).sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))[0];
  return {
    ...c,
    totalTasks: (c.tasks || []).length,
    completedTasks: (c.tasks || []).length - open.length,
    overdueTasks: ACTIVE.includes(c.status) ? overdue.length : 0,
    nextDueDate: next?.dueDate || null
  };
};

const listChecklists = async ({ type, query = {}, user, scope }) => {
  const filter = { type, isDeleted: false };
  if (query.status) filter.status = query.status;
  const ids = await scopedEmployeeIds(user, scope);
  if (ids) filter.employeeId = { $in: ids };
  if (query.departmentId) {
    const inDept = await Employee.find({ departmentId: query.departmentId }).distinct('_id');
    filter.employeeId = { $in: ids ? inDept.filter((d) => ids.some((i) => sameId(i, d))) : inDept };
  }
  const rows = await Checklist.find(filter)
    .populate(EMP_POPULATE)
    .populate('templateId', 'name')
    .populate('resignationId', 'reason officialLastWorkingDay intendedLastWorkingDay status')
    .sort({ createdAt: -1 })
    .lean();
  // Records of employees that were removed from the database can no longer be acted on
  return rows.filter((r) => r.employeeId).map(withTaskFacts);
};

export const getOnboardings = ({ query, user, scope }) => listChecklists({ type: 'onboarding', query, user, scope });

const loadChecklist = async (id, user, scope, type) => {
  const filter = { _id: id, isDeleted: false };
  if (type) filter.type = type;
  const checklist = await Checklist.findOne(filter)
    .populate(EMP_POPULATE)
    .populate('templateId', 'name')
    .populate('resignationId')
    .populate('tasks.ownerId', 'name email avatar')
    .populate('tasks.completedBy', 'name email')
    .lean();
  if (!checklist) throw new ApiError(404, 'Checklist not found');
  await assertInScope(checklist.employeeId?._id, user, scope, 'checklist');
  return withTaskFacts(checklist);
};

export const getOnboardingById = (id, user, scope) => loadChecklist(id, user, scope, 'onboarding');

/* ================================================================== my tasks */

export const getMyAssignedTasks = async ({ user }) => {
  const emp = await Employee.findOne({ userId: user._id }).select('_id').lean();
  const or = [{ 'tasks.ownerId': user._id }];
  if (emp) or.push({ employeeId: emp._id, 'tasks.roleAssignee': 'employee' });

  const checklists = await Checklist.find({ isDeleted: false, status: { $ne: 'cancelled' }, $or: or })
    .populate('employeeId', 'name employeeCode avatar')
    .lean();

  const mine = [];
  for (const chk of checklists) {
    for (const t of chk.tasks) {
      const isOwner = sameId(t.ownerId, user._id) || (emp && sameId(chk.employeeId, emp._id) && t.roleAssignee === 'employee');
      if (!isOwner) continue;
      mine.push({
        _id: t._id,
        checklistId: chk._id,
        checklistType: chk.type,
        checklistStatus: chk.status,
        employeeId: chk.employeeId?._id,
        employeeName: chk.employeeId?.name || 'Employee',
        employeeCode: chk.employeeId?.employeeCode || '',
        employeeAvatar: chk.employeeId?.avatar || '',
        isSelf: Boolean(emp && sameId(chk.employeeId, emp._id)),
        title: t.title,
        description: t.description,
        category: t.category,
        roleAssignee: t.roleAssignee,
        dueDate: t.dueDate,
        completed: t.completed,
        completedAt: t.completedAt,
        notes: t.notes
      });
    }
  }
  return mine.sort((a, b) => (a.dueDate ? new Date(a.dueDate) : Infinity) - (b.dueDate ? new Date(b.dueDate) : Infinity));
};

const findTask = async (taskId) => {
  const checklist = await Checklist.findOne({ 'tasks._id': taskId, isDeleted: false });
  const task = checklist?.tasks.id(taskId);
  if (!task) throw new ApiError(404, 'Checklist task not found');
  return { checklist, task };
};

const canWorkTask = async (checklist, task, user, scope) => {
  if (scope === 'all') return true;
  if (sameId(task.ownerId, user._id)) return true;
  const emp = await Employee.findOne({ userId: user._id }).select('_id').lean();
  return Boolean(emp && sameId(checklist.employeeId, emp._id) && task.roleAssignee === 'employee');
};

const announceCompletion = async (checklist) => {
  const emp = await Employee.findById(checklist.employeeId).select('name userId managerId departmentId').lean();
  const owners = await resolveOwners(emp || {});
  const isOn = checklist.type === 'onboarding';
  tell([...(await hrUserIds()), owners.manager, emp?.userId], {
    title: isOn ? 'Onboarding complete' : 'Exit clearance complete',
    body: isOn ? `${emp?.name} has finished every onboarding task.` : `${emp?.name} is fully cleared. Service letters and the final settlement can now go ahead.`,
    link: isOn ? '/onboarding' : '/offboarding'
  });
};

export const completeChecklistTask = async ({ taskId, user, scope, notes = '', ipAddress, userAgent }) => {
  const { checklist, task } = await findTask(taskId);
  if (checklist.status === 'cancelled') throw new ApiError(400, 'This checklist was cancelled');
  if (task.completed) throw new ApiError(400, 'This task is already completed');
  if (!(await canWorkTask(checklist, task, user, scope))) {
    throw new ApiError(403, 'You do not have permission to mark this task as completed');
  }

  task.completed = true;
  task.completedAt = new Date();
  task.completedBy = user._id;
  if (notes) task.notes = notes;
  const wasDone = checklist.status === 'completed';
  recompute(checklist);

  // Exit clearance never completes while company assets are still out
  if (checklist.type === 'offboarding' && (task.category === 'it' || checklist.status === 'completed')) {
    await assertEmployeeAssetClearance(checklist.employeeId);
  }
  await checklist.save();
  if (!wasDone && checklist.status === 'completed') announceCompletion(checklist);

  audit(user, 'onboard.manage', 'Checklist', checklist._id, { after: { taskId, taskTitle: task.title, progressPercent: checklist.progressPercent }, ipAddress, userAgent });
  return { checklist, task };
};

export const reopenChecklistTask = async ({ taskId, user, scope }) => {
  const { checklist, task } = await findTask(taskId);
  if (checklist.status === 'cancelled') throw new ApiError(400, 'This checklist was cancelled');
  if (!task.completed) throw new ApiError(400, 'This task is not completed');
  if (scope !== 'all' && !sameId(task.completedBy, user._id) && !(await canWorkTask(checklist, task, user, scope))) {
    throw new ApiError(403, 'You cannot reopen this task');
  }
  task.completed = false;
  task.completedAt = null;
  task.completedBy = null;
  recompute(checklist);
  await checklist.save();
  audit(user, 'onboard.manage', 'Checklist', checklist._id, { after: { reopenedTask: task.title, progressPercent: checklist.progressPercent } });
  return { checklist, task };
};

export const addChecklistTask = async ({ id, type, taskData, user, scope }) => {
  const checklist = await Checklist.findOne({ _id: id, type, isDeleted: false });
  if (!checklist) throw new ApiError(404, 'Checklist not found');
  await assertInScope(checklist.employeeId, user, scope, 'checklist');
  if (!ACTIVE.includes(checklist.status) && checklist.status !== 'completed') throw new ApiError(400, 'Tasks cannot be added to a cancelled checklist');

  const employee = await Employee.findById(checklist.employeeId).lean();
  const owners = await resolveOwners(employee);
  checklist.tasks.push({
    title: taskData.title,
    description: taskData.description || '',
    category: taskData.category,
    roleAssignee: taskData.roleAssignee,
    ownerId: owners[taskData.roleAssignee] || null,
    dueDate: taskData.dueDate ? new Date(taskData.dueDate) : new Date(),
    completed: false
  });
  recompute(checklist);
  await checklist.save();
  tell([owners[taskData.roleAssignee]], { title: 'New lifecycle task', body: `${taskData.title} (${employee.name})`, link: '/onboarding/my-tasks' });
  audit(user, 'onboard.manage', 'Checklist', checklist._id, { after: { addedTask: taskData.title } });
  return checklist;
};

export const cancelChecklist = async ({ id, type, reason, user, scope }) => {
  const checklist = await Checklist.findOne({ _id: id, type, isDeleted: false });
  if (!checklist) throw new ApiError(404, 'Checklist not found');
  await assertInScope(checklist.employeeId, user, scope, 'checklist');
  if (!ACTIVE.includes(checklist.status)) throw new ApiError(400, `A ${checklist.status.replace('_', ' ')} checklist cannot be cancelled`);
  checklist.status = 'cancelled';
  checklist.cancelReason = reason;
  checklist.cancelledAt = new Date();
  await checklist.save();
  audit(user, 'onboard.manage', 'Checklist', checklist._id, { after: { status: 'cancelled', reason } });
  return checklist;
};

/** Notifies every owner with an open task on the checklist. */
export const remindChecklist = async ({ id, type, user, scope }) => {
  const checklist = await Checklist.findOne({ _id: id, type, isDeleted: false }).populate('employeeId', 'name userId').lean();
  if (!checklist) throw new ApiError(404, 'Checklist not found');
  await assertInScope(checklist.employeeId?._id, user, scope, 'checklist');
  if (!ACTIVE.includes(checklist.status)) throw new ApiError(400, 'Only open checklists can be reminded');

  const pending = new Map();
  for (const t of checklist.tasks.filter((x) => !x.completed)) {
    const owner = t.ownerId || (t.roleAssignee === 'employee' ? checklist.employeeId?.userId : null);
    if (owner) pending.set(String(owner), (pending.get(String(owner)) || 0) + 1);
  }
  await Promise.all(
    [...pending].map(([owner, n]) =>
      tell([owner], {
        title: checklist.type === 'onboarding' ? 'Onboarding tasks waiting' : 'Exit clearance tasks waiting',
        body: `${n} open task${n > 1 ? 's' : ''} for ${checklist.employeeId?.name}.`,
        link: '/onboarding/my-tasks'
      })
    )
  );
  const unassigned = checklist.tasks.filter((t) => !t.completed && !t.ownerId && t.roleAssignee !== 'employee').length;
  return { reminded: pending.size, unassigned };
};

/* =============================================================== resignations */

export const submitResignation = async ({ resignationData, user, ipAddress, userAgent }) => {
  const employee = await Employee.findOne({ userId: user._id });
  if (!employee) throw new ApiError(404, 'No employee record linked to current user account');

  if (await Resignation.exists({ employeeId: employee._id, status: { $in: ['submitted', 'accepted'] }, isDeleted: false })) {
    throw new ApiError(400, 'An active resignation is already in progress');
  }
  const intended = new Date(resignationData.intendedLastWorkingDay);
  if (startOfDay(intended) < startOfDay(new Date())) {
    throw new ApiError(400, 'Intended last working day cannot be in the past');
  }

  const resignation = await Resignation.create({
    employeeId: employee._id,
    intendedLastWorkingDay: intended,
    reason: resignationData.reason,
    comments: resignationData.comments || '',
    submissionDate: new Date(),
    status: 'submitted'
  });

  const owners = await resolveOwners(employee);
  tell([...(await hrUserIds()), owners.manager], {
    title: 'New resignation submitted',
    body: `${employee.name} has resigned. Intended last working day: ${fmtDay(intended)}.`,
    link: '/resignations'
  });
  audit(user, 'resignation.submit', 'Resignation', resignation._id, { after: resignation.toObject(), ipAddress, userAgent });
  return resignation;
};

export const withdrawResignation = async ({ id, user }) => {
  const employee = await Employee.findOne({ userId: user._id }).select('_id name managerId departmentId userId');
  const resignation = await Resignation.findOne({ _id: id, isDeleted: false });
  if (!resignation) throw new ApiError(404, 'Resignation record not found');
  if (!employee || !sameId(resignation.employeeId, employee._id)) throw new ApiError(403, 'You can only withdraw your own resignation');
  if (resignation.status !== 'submitted') throw new ApiError(400, 'Only a resignation that is still under review can be withdrawn');

  resignation.status = 'withdrawn';
  resignation.withdrawnAt = new Date();
  await resignation.save();

  const owners = await resolveOwners(employee);
  tell([...(await hrUserIds()), owners.manager], { title: 'Resignation withdrawn', body: `${employee.name} withdrew their resignation.`, link: '/resignations' });
  audit(user, 'resignation.submit', 'Resignation', resignation._id, { after: { status: 'withdrawn' } });
  return resignation;
};

const exitFacts = async (resignations) => {
  const ids = resignations.map((r) => r._id);
  const empIds = resignations.map((r) => r.employeeId?._id || r.employeeId);
  const [interviews, checklists] = await Promise.all([
    ExitInterview.find({ resignationId: { $in: ids } }).distinct('resignationId'),
    Checklist.find({ employeeId: { $in: empIds }, type: 'offboarding', isDeleted: false, status: { $ne: 'cancelled' } })
      .select('employeeId status progressPercent resignationId').sort({ createdAt: -1 }).lean()
  ]);
  const hasInterview = new Set(interviews.map(String));
  return (r) => {
    const chk = checklists.find((c) => sameId(c.resignationId, r._id)) || (r.status === 'accepted' ? checklists.find((c) => sameId(c.employeeId, r.employeeId)) : null);
    return {
      ...r,
      exitInterviewSubmitted: hasInterview.has(String(r._id)),
      clearance: chk ? { checklistId: chk._id, status: chk.status, progressPercent: chk.progressPercent } : null
    };
  };
};

export const getMyResignation = async ({ user }) => {
  const employee = await Employee.findOne({ userId: user._id }).select('_id').lean();
  if (!employee) return null;
  const resignation = await Resignation.findOne({ employeeId: employee._id, isDeleted: false })
    .sort({ createdAt: -1 })
    .populate('decidedBy', 'name')
    .populate('handoverEmployeeId', 'name employeeCode avatar')
    .lean();
  if (!resignation) return null;
  return (await exitFacts([resignation]))(resignation);
};

export const getResignations = async ({ query = {}, user, scope }) => {
  const filter = { isDeleted: false };
  if (query.status) filter.status = query.status;
  const ids = await scopedEmployeeIds(user, scope);
  if (ids) filter.employeeId = { $in: ids };

  const rows = await Resignation.find(filter)
    .populate(EMP_POPULATE)
    .populate('decidedBy', 'name email')
    .populate('handoverEmployeeId', 'name employeeCode avatar')
    .sort({ submissionDate: -1 })
    .lean();
  const facts = await exitFacts(rows);
  return rows.filter((r) => r.employeeId).map(facts);
};

export const decideResignation = async ({ id, decisionData, user, scope, ipAddress, userAgent }) => {
  const resignation = await Resignation.findOne({ _id: id, isDeleted: false });
  if (!resignation) throw new ApiError(404, 'Resignation record not found');
  await assertInScope(resignation.employeeId, user, scope, 'resignation');
  await assertSuperAdminIfApplicantIsHR(resignation.employeeId, user, 'resignation request');
  if (resignation.status !== 'submitted') throw new ApiError(400, `This resignation is already ${resignation.status}`);

  const employee = await Employee.findById(resignation.employeeId);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (sameId(employee.userId, user._id)) throw new ApiError(403, 'You cannot decide your own resignation');

  const before = resignation.toObject();
  resignation.status = decisionData.status;
  resignation.decidedBy = user._id;
  resignation.decidedAt = new Date();
  if (decisionData.comments) resignation.decisionComments = decisionData.comments;

  let handover = null;
  if (decisionData.status === 'accepted') {
    const lwd = new Date(decisionData.officialLastWorkingDay);
    if (startOfDay(lwd) < startOfDay(resignation.submissionDate)) {
      throw new ApiError(400, 'Official last working day cannot be before the resignation was submitted');
    }
    if (decisionData.handoverEmployeeId) {
      if (sameId(decisionData.handoverEmployeeId, employee._id)) throw new ApiError(400, 'Handover must go to another employee');
      handover = await Employee.findOne({ _id: decisionData.handoverEmployeeId, isDeleted: false, status: { $in: ['Active', 'Probation'] } }).select('name userId').lean();
      if (!handover) throw new ApiError(400, 'Handover employee must be an active employee');
      resignation.handoverEmployeeId = handover._id;
    }
    resignation.officialLastWorkingDay = lwd;
    if (Number.isInteger(decisionData.noticePeriodDays)) resignation.noticePeriodDays = decisionData.noticePeriodDays;
  } else {
    resignation.rejectionReason = decisionData.rejectionReason || '';
  }
  await resignation.save();

  if (decisionData.status === 'accepted') {
    employee.status = 'Notice';
    await employee.save();
    await initOffboardingForEmployee({ employeeId: employee._id, lastWorkingDay: resignation.officialLastWorkingDay, exitType: 'resignation', resignationId: resignation._id });
  }

  const owners = await resolveOwners(employee);
  const accepted = decisionData.status === 'accepted';
  tell([employee.userId], {
    title: `Resignation ${accepted ? 'accepted' : 'not accepted'}`,
    body: accepted
      ? `Your last working day is ${fmtDay(resignation.officialLastWorkingDay)}. Your exit clearance checklist is open.`
      : `Your resignation was not accepted. Reason: ${resignation.rejectionReason || 'please contact HR'}.`,
    link: '/resignations'
  });
  if (accepted) {
    tell([owners.manager].filter((m) => !sameId(m, user._id)), { title: 'Resignation accepted', body: `${employee.name} leaves on ${fmtDay(resignation.officialLastWorkingDay)}.`, link: '/offboarding' });
    if (handover?.userId) tell([handover.userId], { title: 'Work handover assigned', body: `You will take over ${employee.name}'s work before ${fmtDay(resignation.officialLastWorkingDay)}.`, link: '/resignations' });
  }

  audit(user, 'offboard.manage', 'Resignation', resignation._id, { before, after: resignation.toObject(), ipAddress, userAgent });
  return resignation;
};

/* ============================================================ exit clearance */

/**
 * Opens the exit clearance for an employee once; due dates count from the last working day.
 * Called on accepted resignations and by the employees module on termination / notice.
 */
export const initOffboardingForEmployee = async ({ employeeId, lastWorkingDay = null, exitType = 'resignation', resignationId = null }) => {
  const existing = await Checklist.findOne({ employeeId, type: 'offboarding', isDeleted: false, status: { $ne: 'cancelled' } });
  if (existing) {
    if (lastWorkingDay && !existing.lastWorkingDay) {
      existing.lastWorkingDay = lastWorkingDay;
      existing.resignationId = existing.resignationId || resignationId;
      await existing.save();
    }
    return existing;
  }

  const employee = await Employee.findById(employeeId).lean();
  if (!employee) return null;
  const template = await pickTemplate('offboarding', employee.departmentId);
  const owners = await resolveOwners(employee);
  const lwd = lastWorkingDay ? new Date(lastWorkingDay) : new Date();

  const checklist = await Checklist.create({
    employeeId: employee._id,
    templateId: template?._id || null,
    type: 'offboarding',
    status: 'pending',
    startDate: new Date(),
    lastWorkingDay: lwd,
    exitType,
    resignationId,
    progressPercent: 0,
    tasks: buildTasks(template?.tasks?.length ? template.tasks : DEFAULT_OFFBOARDING, owners, lwd)
  });
  tell([owners.manager, owners.hr, owners.it_admin], { title: 'Exit clearance opened', body: `Clearance tasks for ${employee.name} are due by ${fmtDay(lwd)}.`, link: '/onboarding/my-tasks' });
  return checklist;
};

export const getOffboardings = async ({ query, user, scope }) => {
  const rows = await listChecklists({ type: 'offboarding', query, user, scope });
  const assets = await Asset.aggregate([
    { $match: { isDeleted: false, status: 'assigned', assignedTo: { $in: rows.map((r) => r.employeeId?._id).filter(Boolean) } } },
    { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
  ]);
  const byEmp = new Map(assets.map((a) => [String(a._id), a.count]));
  return rows.map((r) => ({
    ...r,
    lastWorkingDay: r.lastWorkingDay || r.resignationId?.officialLastWorkingDay || null,
    assetsOutstanding: byEmp.get(String(r.employeeId?._id)) || 0,
    pendingCategories: [...new Set(r.tasks.filter((t) => !t.completed).map((t) => t.category))]
  }));
};

export const getOffboardingById = async ({ id, user, scope }) => {
  const checklist = await loadChecklist(id, user, scope, 'offboarding');
  const assets = await getEmployeeActiveAssets(checklist.employeeId._id);
  return { ...checklist, lastWorkingDay: checklist.lastWorkingDay || checklist.resignationId?.officialLastWorkingDay || null, assets };
};

export const signoffDepartmentClearance = async ({ id, departmentCategory, user, scope, notes = '', ipAddress, userAgent }) => {
  const checklist = await Checklist.findOne({ _id: id, type: 'offboarding', isDeleted: false });
  if (!checklist) throw new ApiError(404, 'Offboarding checklist not found');
  if (scope !== 'all') {
    if (scope === 'own') throw new ApiError(403, 'Employees cannot sign off clearance approvals.');
    if (departmentCategory !== 'department') throw new ApiError(403, 'Department managers can only sign off the department clearance.');
    await assertInScope(checklist.employeeId, user, scope, 'exit clearance');
  }
  if (!ACTIVE.includes(checklist.status)) throw new ApiError(400, `This clearance is already ${checklist.status}`);

  const open = checklist.tasks.filter((t) => t.category === departmentCategory && !t.completed);
  if (!checklist.tasks.some((t) => t.category === departmentCategory)) throw new ApiError(400, `This checklist has no ${departmentCategory} tasks`);
  if (!open.length) throw new ApiError(400, `The ${departmentCategory} clearance is already signed off`);

  const now = new Date();
  open.forEach((t) => {
    t.completed = true;
    t.completedAt = now;
    t.completedBy = user._id;
    if (notes) t.notes = notes;
  });
  recompute(checklist);
  if (departmentCategory === 'it' || checklist.status === 'completed') {
    await assertEmployeeAssetClearance(checklist.employeeId);
  }
  await checklist.save();
  if (checklist.status === 'completed') announceCompletion(checklist);

  audit(user, 'offboard.manage', 'Checklist', checklist._id, { after: { departmentCategory, progressPercent: checklist.progressPercent }, ipAddress, userAgent });
  return checklist;
};

/* ================================================================ settlement */

/**
 * What stands between this employee and the payroll final settlement. Payroll computes the money;
 * this read-out shows its status beside live loans, leave and assets.
 */
export const getEmployeeSettlementSummary = async ({ id, user, scope }) => {
  const checklist = await Checklist.findOne({ _id: id, isDeleted: false }).populate('employeeId').populate('resignationId').lean();
  if (!checklist?.employeeId) throw new ApiError(404, 'Checklist not found');
  const employee = checklist.employeeId;
  await assertInScope(employee._id, user, scope, 'settlement');

  const year = new Date().getFullYear();
  const [loans, balance, assets, settlement] = await Promise.all([
    Loan.find({ employeeId: employee._id, status: { $in: ['approved', 'active'] }, remainingBalance: { $gt: 0 }, 'disbursement.status': { $ne: 'pending' } })
      .select('loanId type amount remainingBalance').lean(),
    LeaveBalance.findOne({ employeeId: employee._id, year }).populate('balances.leaveTypeId', 'name isPaid').lean(),
    getEmployeeActiveAssets(employee._id),
    FinalSettlement.findOne({ employeeId: employee._id, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 })
      .select('reference status netSettlement totalEarnings totalDeductions lastWorkingDate createdAt').lean()
  ]);

  const leave = (balance?.balances || []).map((b) => ({
    leaveType: b.leaveTypeId?.name || 'Leave',
    isPaid: Boolean(b.leaveTypeId?.isPaid),
    availableDays: Math.max(0, (b.allocatedDays || 0) + (b.carriedForwardDays || 0) - (b.usedDays || 0) - (b.pendingDays || 0) - (b.encashedDays || 0))
  }));
  const lastWorkingDay = checklist.lastWorkingDay || checklist.resignationId?.officialLastWorkingDay || checklist.resignationId?.intendedLastWorkingDay || null;

  return {
    employeeId: employee._id,
    employeeName: employee.name,
    employeeCode: employee.employeeCode,
    joiningDate: employee.joiningDate,
    lastWorkingDay,
    exitType: checklist.exitType || 'resignation',
    clearanceStatus: checklist.status,
    clearanceProgress: checklist.progressPercent,
    outstandingLoansPaisa: loans.reduce((a, l) => a + l.remainingBalance, 0),
    loans,
    encashableLeaveDays: leave.filter((l) => l.isPaid).reduce((a, l) => a + l.availableDays, 0),
    leave,
    assets,
    settlement,
    canStartSettlement: !settlement && ['Notice', 'Resigned', 'Terminated'].includes(employee.status)
  };
};

/* ================================================================ deactivation */

export const runAccountDeactivationJob = async () => {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const due = await Resignation.find({ status: 'accepted', officialLastWorkingDay: { $lte: today }, isDeleted: false });

  const processedEmployees = [];
  for (const res of due) {
    const employee = await Employee.findById(res.employeeId);
    // Only people still serving notice: HR may have retained someone after accepting
    if (!employee || employee.status !== 'Notice') continue;
    employee.status = 'Resigned';
    await employee.save();
    if (employee.userId) await User.findByIdAndUpdate(employee.userId, { isActive: false, refreshTokenHash: null });
    processedEmployees.push(employee.name);
    recordAuditLog({
      actorId: employee.userId || employee._id,
      action: 'offboard.manage',
      module: 'onboarding',
      resource: 'Employee',
      resourceId: employee._id,
      after: { status: 'Resigned', userDeactivated: true },
      notes: 'Automated deactivation on official last working day.'
    }).catch((err) => console.error('[Audit Error]', err.message));
  }
  return { deactivatedCount: processedEmployees.length, processedEmployees };
};

/* ================================================================ welcome email */

export const sendWelcomeEmail = async ({ id, user, scope }) => {
  const checklist = await Checklist.findOne({ _id: id, isDeleted: false }).populate('employeeId', 'name email');
  if (!checklist?.employeeId) throw new ApiError(404, 'Checklist not found');
  await assertInScope(checklist.employeeId._id, user, scope, 'checklist');
  const { email, name } = checklist.employeeId;
  if (!email) throw new ApiError(400, 'Employee does not have an email address');
  // resend: never email a placeholder password the account doesn't actually have
  await emailService.sendWelcomeOnboardingEmail(email, name, null);
  return { message: `Welcome email sent to ${email}` };
};

/* ============================================================== exit interview */

export const submitExitInterview = async ({ interviewData, user, ipAddress, userAgent }) => {
  const employee = await Employee.findOne({ userId: user._id });
  if (!employee) throw new ApiError(404, 'Employee record not found');
  const resignation = await Resignation.findOne({ _id: interviewData.resignationId, employeeId: employee._id, isDeleted: false });
  if (!resignation) throw new ApiError(404, 'Resignation record not found or does not belong to you');
  if (resignation.status !== 'accepted') throw new ApiError(400, 'The exit interview opens once your resignation is accepted');
  if (await ExitInterview.exists({ resignationId: resignation._id })) {
    throw new ApiError(400, 'An exit interview has already been submitted for this resignation');
  }

  const interview = await ExitInterview.create({
    employeeId: employee._id,
    resignationId: resignation._id,
    ratings: interviewData.ratings,
    primaryReason: interviewData.primaryReason,
    feedbackManagement: interviewData.feedbackManagement || '',
    feedbackCompany: interviewData.feedbackCompany || '',
    wouldRecommend: interviewData.wouldRecommend ?? true,
    isConfidential: true
  });
  audit(user, 'offboard.view', 'ExitInterview', interview._id, { after: { resignationId: interview.resignationId, confidential: true }, ipAddress, userAgent });
  return interview;
};

export const getExitInterviewByResignation = async ({ resignationId, scope }) => {
  if (scope !== 'all') throw new ApiError(403, 'Exit interviews are confidential and restricted to HR');
  const interview = await ExitInterview.findOne({ resignationId }).populate('employeeId', 'name employeeCode avatar').populate('resignationId');
  if (!interview) throw new ApiError(404, 'Exit interview not found');
  return interview;
};

/* ==================================================================== overview */

const RATING_KEYS = ['cultureRating', 'managementRating', 'compensationRating', 'workLifeBalanceRating', 'careerGrowthRating'];

/** Lifecycle dashboard: counts, joiners vs leavers, reasons, exit sentiment, upcoming exits, overdue work. */
export const getLifecycleOverview = async ({ user, scope }) => {
  const ids = await scopedEmployeeIds(user, scope);
  const empMatch = ids ? { employeeId: { $in: ids } } : {};
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const in30 = new Date(now.getTime() + 30 * DAY);
  const trendStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [allChecklists, allResignations, inNotice, joiners, interviews] = await Promise.all([
    Checklist.find({ ...empMatch, isDeleted: false }).populate(EMP_POPULATE).populate('resignationId', 'officialLastWorkingDay').lean(),
    Resignation.find({ ...empMatch, isDeleted: false }).populate(EMP_POPULATE).lean(),
    Employee.countDocuments({ isDeleted: false, status: 'Notice', ...(ids ? { _id: { $in: ids } } : {}) }),
    Employee.find({ isDeleted: false, joiningDate: { $gte: trendStart }, ...(ids ? { _id: { $in: ids } } : {}) }).select('joiningDate').lean(),
    scope === 'all' ? ExitInterview.find({}).lean() : Promise.resolve(null)
  ]);

  const checklists = allChecklists.filter((c) => c.employeeId);
  const resignations = allResignations.filter((r) => r.employeeId);
  const onboarding = checklists.filter((c) => c.type === 'onboarding');
  const offboarding = checklists.filter((c) => c.type === 'offboarding' && c.status !== 'cancelled');
  const lwdOf = (c) => c.lastWorkingDay || c.resignationId?.officialLastWorkingDay || c.startDate;

  const overdue = [];
  for (const c of checklists.filter((x) => ACTIVE.includes(x.status))) {
    for (const t of c.tasks) {
      if (!t.completed && t.dueDate && new Date(t.dueDate) < now) {
        overdue.push({ taskId: t._id, checklistId: c._id, checklistType: c.type, title: t.title, category: t.category, roleAssignee: t.roleAssignee, dueDate: t.dueDate, employee: { _id: c.employeeId?._id, name: c.employeeId?.name, avatar: c.employeeId?.avatar, employeeCode: c.employeeId?.employeeCode } });
      }
    }
  }
  overdue.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  const statusCounts = (list) => ['pending', 'in_progress', 'completed', 'cancelled'].reduce((acc, s) => ({ ...acc, [s]: list.filter((c) => c.status === s).length }), {});

  const trend = Array.from({ length: 6 }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const to = new Date(now.getFullYear(), now.getMonth() - 4 + i, 1);
    const inMonth = (d) => d && new Date(d) >= from && new Date(d) < to;
    return {
      month: from.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
      joiners: joiners.filter((e) => inMonth(e.joiningDate)).length,
      leavers: offboarding.filter((c) => inMonth(lwdOf(c))).length
    };
  });

  const reasons = Object.entries(
    resignations.filter((r) => r.status !== 'withdrawn').reduce((acc, r) => ({ ...acc, [r.reason]: (acc[r.reason] || 0) + 1 }), {})
  ).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);

  const byDept = new Map();
  for (const c of onboarding.filter((x) => x.status !== 'cancelled')) {
    const name = c.employeeId?.departmentId?.name || 'No department';
    const row = byDept.get(name) || { department: name, total: 0, completed: 0, progressSum: 0 };
    row.total += 1;
    row.completed += c.status === 'completed' ? 1 : 0;
    row.progressSum += c.progressPercent || 0;
    byDept.set(name, row);
  }

  const upcomingExits = offboarding
    .filter((c) => ACTIVE.includes(c.status) || (lwdOf(c) && new Date(lwdOf(c)) >= startOfDay(now)))
    .filter((c) => lwdOf(c) && new Date(lwdOf(c)) <= in30 && new Date(lwdOf(c)) >= startOfDay(now))
    .map((c) => ({ checklistId: c._id, lastWorkingDay: lwdOf(c), status: c.status, progressPercent: c.progressPercent, exitType: c.exitType || 'resignation', employee: { _id: c.employeeId?._id, name: c.employeeId?.name, avatar: c.employeeId?.avatar, employeeCode: c.employeeId?.employeeCode, department: c.employeeId?.departmentId?.name || '' } }))
    .sort((a, b) => new Date(a.lastWorkingDay) - new Date(b.lastWorkingDay));

  let exitInterviews = null;
  if (interviews) {
    const n = interviews.length;
    exitInterviews = {
      count: n,
      averages: RATING_KEYS.map((k) => ({ key: k, average: n ? Number((interviews.reduce((a, i) => a + (i.ratings?.[k] || 0), 0) / n).toFixed(2)) : 0 })),
      recommendPercent: n ? Math.round((interviews.filter((i) => i.wouldRecommend).length / n) * 100) : 0
    };
  }

  return {
    counts: {
      activeOnboardings: onboarding.filter((c) => ACTIVE.includes(c.status)).length,
      activeClearances: offboarding.filter((c) => ACTIVE.includes(c.status)).length,
      overdueTasks: overdue.length,
      pendingResignations: resignations.filter((r) => r.status === 'submitted').length,
      inNotice,
      exitsThisMonth: offboarding.filter((c) => { const d = lwdOf(c); return d && new Date(d) >= monthStart && new Date(d) < nextMonth; }).length,
      joinersThisMonth: joiners.filter((e) => new Date(e.joiningDate) >= monthStart && new Date(e.joiningDate) < nextMonth).length
    },
    onboardingStatus: statusCounts(onboarding),
    clearanceStatus: statusCounts(offboarding),
    resignationStatus: ['submitted', 'accepted', 'rejected', 'withdrawn'].reduce((acc, s) => ({ ...acc, [s]: resignations.filter((r) => r.status === s).length }), {}),
    trend,
    reasons,
    onboardingByDepartment: [...byDept.values()].map(({ progressSum, ...r }) => ({ ...r, averageProgress: r.total ? Math.round(progressSum / r.total) : 0 })),
    upcomingExits,
    overdueTasks: overdue.slice(0, 12),
    exitInterviews
  };
};

/* ============================================================== service letters */

export const streamServiceLetterPdf = async ({ employeeId, type, user, scope, res }) => {
  const employee = await Employee.findById(employeeId).populate('departmentId').populate('designationId');
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (scope !== 'all') {
    const isSelf = sameId(employee.userId, user._id);
    if (!isSelf) {
      if (scope === 'own') throw new ApiError(403, 'Forbidden: You can only download your own service letters.');
      await assertInScope(employee._id, user, scope, 'employee');
    }
  }

  const offboarding = await Checklist.findOne({ employeeId, type: 'offboarding', isDeleted: false, status: { $ne: 'cancelled' } })
    .sort({ createdAt: -1 }).populate('resignationId', 'officialLastWorkingDay');
  if (!offboarding || offboarding.status !== 'completed') {
    throw new ApiError(400, 'Cannot generate service letter: All departmental exit clearances must be completed first.');
  }

  const isRelieving = type === 'relieving';
  const safeCode = (employee.employeeCode || 'EMP').replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeCode}_${isRelieving ? 'relieving' : 'experience'}_letter.pdf"`);

  let companyName = 'HRM ENTERPRISE SUITE';
  try {
    const company = await SettingService.getSetting('company');
    if (company?.name) companyName = company.name.toUpperCase();
  } catch {
    // keep the default name
  }

  const long = (d) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const joined = employee.joiningDate ? long(employee.joiningDate) : 'date of joining';
  const lwdDate = offboarding.lastWorkingDay || offboarding.resignationId?.officialLastWorkingDay || offboarding.completedDate;
  const lwd = lwdDate ? long(lwdDate) : 'last working day';
  const role = employee.designationId?.title || 'Staff Member';
  const dept = employee.departmentId?.name || 'Operations';

  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  doc.pipe(res);
  doc.fontSize(20).font('Helvetica-Bold').text(companyName, { align: 'center' })
    .fontSize(10).font('Helvetica').text('Human Resources', { align: 'center' }).moveDown(2);
  doc.fontSize(14).font('Helvetica-Bold').text(isRelieving ? 'RELIEVING LETTER' : 'EXPERIENCE CERTIFICATE', { align: 'center', underline: true }).moveDown(1.5);
  doc.fontSize(10).font('Helvetica').text(`Date: ${long(new Date())}`, { align: 'right' })
    .text(`Ref: HR/${new Date().getFullYear()}/${employee.employeeCode || '001'}`).moveDown(1.5);
  doc.fontSize(11).font('Helvetica-Bold').text('TO WHOM IT MAY CONCERN').moveDown(1);

  const body = isRelieving
    ? `This is to certify that ${employee.name} (Employee Code: ${employee.employeeCode || 'N/A'}) was employed with us as ${role} in the ${dept} department from ${joined} to ${lwd}.\n\n` +
      `${employee.name} has completed the handover and received clearance from every department, and is relieved of their duties effective ${lwd}.\n\n` +
      'We wish them the very best in their future endeavours.'
    : `This is to certify that ${employee.name} worked with our organisation as ${role} in the ${dept} department from ${joined} to ${lwd}.\n\n` +
      'During this time we found them diligent and dedicated, and a valued member of the team. All company assets and commitments have been cleared.\n\n' +
      'We thank them for their contribution and wish them continued success.';
  doc.font('Helvetica').fontSize(11).text(body, { align: 'justify', lineGap: 6 }).moveDown(3);
  doc.fontSize(10).font('Helvetica-Bold').text('Authorised signatory').moveDown(0.5)
    .font('Helvetica').text('Human Resources').text(companyName);
  doc.end();
};
