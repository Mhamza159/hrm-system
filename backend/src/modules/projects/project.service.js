/**
 * @file project.service.js
 * @description Domain Business Logic for Module M22 Projects & Timesheets.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Rows 22.1 to 22.7)
 * - Layer: Service Layer (Business rules, validations, database interactions, audit logs)
 * - Invariants:
 *   1. 24h Daily Cap: Cumulative logged hours for an employee on any day <= 24.0h.
 *   2. Project Roster Isolation: Only assigned team members can log time to a project.
 *   3. Approval Immutability: Approved timesheets cannot be modified or deleted.
 *   4. Profitability Restriction: Hourly labor cost derived from active SalaryStructure; Super Admin only.
 */

import mongoose from 'mongoose';
import { Client } from '../../models/client.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Timesheet } from '../../models/timesheet.model.js';
import { Employee } from '../../models/employee.model.js';
import { Department } from '../../models/department.model.js';
import { Team } from '../../models/team.model.js';
import { User } from '../../models/user.model.js';
import { SalaryStructure } from '../../models/salaryStructure.model.js';
import { Holiday } from '../../models/holiday.model.js';
import { Leave } from '../../models/leave.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { assertSuperAdminIfApplicantIsHR, isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { notifyProjectMembersAssigned } from './projectNotification.service.js';

// =========================================================================
// DATE & ISO WEEK UTILITIES
// =========================================================================

/**
 * Normalizes a date to Monday 00:00:00.000 UTC of its week.
 */
export const getMondayOfWeek = (inputDate) => {
  let d;
  if (typeof inputDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(inputDate)) {
    const parts = inputDate.slice(0, 10).split('-').map(Number);
    d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0));
  } else {
    d = new Date(inputDate);
  }
  if (isNaN(d.getTime())) {
    throw new ApiError(400, 'Invalid date format provided for week calculation');
  }
  const day = d.getUTCDay();
  const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff, 0, 0, 0, 0));
};

/**
 * Returns ISO week format string, e.g. "2026-W45"
 */
export const getIsoWeekString = (inputDate) => {
  const date = new Date(inputDate);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
  }
  const weekNumber = 1 + Math.ceil((firstThursday - target) / 604800000);
  return `${new Date(firstThursday).getUTCFullYear()}-W${String(weekNumber).padStart(2, '0')}`;
};

/**
 * True when a work date (stored as UTC midnight of the calendar day) is after today in the
 * company time zone (Asia/Karachi, as the attendance module and the jobs use).
 */
export const isFutureWorkDate = (date) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date()); // YYYY-MM-DD
  return new Date(date).toISOString().slice(0, 10) > today;
};

/**
 * Normalizes a calendar date to 00:00:00.000 UTC
 */
export const normalizeToUtcMidnight = (inputDate) => {
  if (typeof inputDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(inputDate)) {
    const parts = inputDate.slice(0, 10).split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0));
  }
  const d = new Date(inputDate);
  if (isNaN(d.getTime())) {
    throw new ApiError(400, 'Invalid date format provided');
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
};

// =========================================================================
// ROW 22.1: CLIENT SERVICES
// =========================================================================

export const createClient = async ({ clientData, user, ipAddress, userAgent }) => {
  const existingClient = await Client.findOne({
    companyName: new RegExp(`^${clientData.companyName.trim()}$`, 'i'),
    isDeleted: false
  });
  if (existingClient) {
    throw new ApiError(409, `A client with company name "${clientData.companyName}" already exists`);
  }

  const client = await Client.create(clientData);

  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Client',
    resourceId: client._id,
    description: `Registered new corporate client "${client.companyName}"`,
    ipAddress,
    userAgent
  });

  return client;
};

export const getClients = async ({ query = {} }) => {
  const { page = 1, limit = 20, search } = query;
  const filter = { isDeleted: false };

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { companyName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } }
    ];
  }

  const skip = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
  const [data, total] = await Promise.all([
    Client.find(filter).sort({ companyName: 1 }).skip(skip).limit(parseInt(limit, 10)).lean(),
    Client.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
      pages: Math.ceil(total / parseInt(limit, 10)) || 1
    }
  };
};

export const getClientById = async (id) => {
  const client = await Client.findOne({ _id: id, isDeleted: false }).lean();
  if (!client) {
    throw new ApiError(404, 'Client not found');
  }
  return client;
};

export const updateClient = async ({ id, updateData, user, ipAddress, userAgent }) => {
  updateData = pickFields(updateData, CLIENT_FIELDS);
  const client = await Client.findOne({ _id: id, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found');
  }

  if (updateData.companyName && updateData.companyName !== client.companyName) {
    const duplicate = await Client.findOne({
      _id: { $ne: id },
      companyName: new RegExp(`^${escapeRegex(updateData.companyName.trim())}$`, 'i'),
      isDeleted: false
    });
    if (duplicate) {
      throw new ApiError(409, `Another client with company name "${updateData.companyName}" already exists`);
    }
  }

  Object.assign(client, updateData);
  await client.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Client',
    resourceId: client._id,
    description: `Updated client profile for "${client.companyName}"`,
    ipAddress,
    userAgent
  });

  return client;
};

export const deleteClient = async ({ id, user, ipAddress, userAgent }) => {
  const client = await Client.findOne({ _id: id, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found');
  }

  const activeProjectsCount = await Project.countDocuments({ clientId: id, isDeleted: false });
  if (activeProjectsCount > 0) {
    throw new ApiError(400, `Cannot delete client with ${activeProjectsCount} active project(s). Reassign or archive projects first.`);
  }

  client.isDeleted = true;
  await client.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Client',
    resourceId: client._id,
    description: `Soft-deleted client "${client.companyName}"`,
    ipAddress,
    userAgent
  });

  return { message: 'Client deleted successfully' };
};

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// =========================================================================
// SCOPE AND FIELD GUARDS (shared by every project write and read by id)
// =========================================================================

// Fields a project form may set; status history, members, progress for auto projects,
// deletion and audit fields are changed only by their own actions
const PROJECT_FIELDS = ['name', 'code', 'description', 'clientId', 'departmentId', 'teamId', 'managerId', 'priority',
  'progress', 'progressMode', 'billingType', 'currency', 'hourlyBillingRatePaisa', 'budgetPaisa', 'status', 'startDate', 'endDate'];
const CLIENT_FIELDS = ['name', 'companyName', 'email', 'phone', 'address', 'currency'];
export const pickFields = (data = {}, allowed) =>
  Object.fromEntries(Object.entries(data || {}).filter(([k, v]) => allowed.includes(k) && v !== undefined));

export const actorEmployeeOf = (user) =>
  Employee.findOne({ userId: user?._id, isDeleted: false }).select('_id departmentId').lean();

/**
 * Query conditions for the projects a viewer may see: everything, their department, or the
 * ones they manage, are a member of, or belong to through an active team.
 */
export const projectScopeFilter = async (user, scope = 'all') => {
  if (scope === 'all') return {};
  const me = await actorEmployeeOf(user);
  if (scope === 'department') {
    return me?.departmentId ? { departmentId: me.departmentId } : { _id: { $in: [] } };
  }
  const or = [{ managerId: user._id }];
  if (me) {
    or.push({ 'members.employeeId': me._id });
    const teams = await Team.find({
      status: 'active',
      isDeleted: false,
      $or: [{ leaderId: me._id }, { members: { $elemMatch: { employeeId: me._id, status: 'active' } } }]
    }).select('_id').lean();
    if (teams.length) or.push({ teamId: { $in: teams.map((t) => t._id) } });
  }
  return { $or: or };
};

/** 403 unless the project is inside the viewer's scope */
export const assertProjectInScope = async (projectOrId, user, scope = 'all') => {
  if (scope === 'all' || !scope) return;
  const id = projectOrId?._id || projectOrId;
  const ok = await Project.exists({ _id: id, isDeleted: false, ...(await projectScopeFilter(user, scope)) });
  if (!ok) {
    throw new ApiError(403, scope === 'department'
      ? 'You can only act on projects within your own department'
      : 'You can only act on projects you manage or work on');
  }
};

/** Budget and billing rates are management information, not for project members */
export const hideProjectFinancials = (project) => {
  if (!project) return project;
  const p = { ...project };
  delete p.budgetPaisa;
  delete p.hourlyBillingRatePaisa;
  if (Array.isArray(p.members)) p.members = p.members.map(({ customHourlyRatePaisa, ...m }) => m);
  return p;
};

/** User accounts often carry no name (it lives on the Employee), so fill the manager's name from there */
export const withManagerNames = async (projects) => {
  const list = (Array.isArray(projects) ? projects : [projects]).filter(Boolean);
  const missing = list.map((p) => p.managerId).filter((m) => m && typeof m === 'object' && m._id && !m.name);
  if (missing.length) {
    const emps = await Employee.find({ userId: { $in: missing.map((m) => m._id) }, isDeleted: false }).select('name userId').lean();
    const byUser = new Map(emps.map((e) => [String(e.userId), e.name]));
    for (const m of missing) m.name = byUser.get(String(m._id)) || m.email || '';
  }
  return projects;
};

// =========================================================================
// ROW 22.1: PROJECT SERVICES
// =========================================================================

/**
 * Generates an auto-incremented Project Code (e.g. PRJ-2026-001).
 */
export const generateProjectCode = async () => {
  const currentYear = new Date().getUTCFullYear();
  const prefix = `PRJ-${currentYear}-`;
  const latestProject = await Project.findOne({
    code: new RegExp(`^${prefix}\\d{3,}$`)
  })
    .sort({ code: -1 })
    .select('code')
    .lean();

  let seq = 1;
  if (latestProject?.code) {
    const parts = latestProject.code.split('-');
    const num = parseInt(parts[2], 10);
    if (!isNaN(num)) {
      seq = num + 1;
    }
  }
  return `${prefix}${String(seq).padStart(3, '0')}`;
};

export const createProject = async ({ projectData: rawProjectData, user, scope = 'all', ipAddress, userAgent }) => {
  const projectData = { ...pickFields(rawProjectData, PROJECT_FIELDS), members: rawProjectData?.members };
  let projectCode = projectData.code ? projectData.code.trim().toUpperCase() : '';
  if (!projectCode) {
    projectCode = await generateProjectCode();
  }

  let actorDepartmentId = null;
  if (scope === 'department') {
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId) {
      throw new ApiError(403, 'Department-scoped user has no assigned department');
    }
    actorDepartmentId = String(actorEmp.departmentId);
    if (String(projectData.departmentId) !== actorDepartmentId) {
      throw new ApiError(403, 'You can only create projects within your own department');
    }
  }

  const [clientExists, departmentExists, existingCode, teamExists, managerExists] = await Promise.all([
    Client.findOne({ _id: projectData.clientId, isDeleted: false }),
    Department.findOne({ _id: projectData.departmentId, isDeleted: false }),
    Project.findOne({ code: projectCode, isDeleted: false }),
    projectData.teamId ? Team.findOne({ _id: projectData.teamId, isDeleted: false }) : Promise.resolve(null),
    User.findOne({ _id: projectData.managerId, isDeleted: { $ne: true } }).select('_id isActive').lean()
  ]);

  if (!clientExists) {
    throw new ApiError(404, 'Selected client does not exist or has been deleted');
  }
  if (!departmentExists) {
    throw new ApiError(404, 'Selected department does not exist or has been deleted');
  }
  if (projectData.teamId && !teamExists) {
    throw new ApiError(404, 'Selected squad/team does not exist or has been deleted');
  }
  if (scope === 'department' && teamExists && String(teamExists.departmentId) !== actorDepartmentId) {
    throw new ApiError(403, 'Cannot assign a team from another department');
  }
  if (!managerExists || managerExists.isActive === false) {
    throw new ApiError(400, 'Selected project manager does not exist or is inactive');
  }
  if (existingCode) {
    throw new ApiError(409, `Project with code "${projectCode}" already exists`);
  }

  const normalizedStart = projectData.startDate ? normalizeToUtcMidnight(projectData.startDate) : null;
  const normalizedEnd = projectData.endDate ? normalizeToUtcMidnight(projectData.endDate) : null;
  if (normalizedStart && normalizedEnd && normalizedEnd < normalizedStart) {
    throw new ApiError(400, 'End date cannot be earlier than start date');
  }

  // Validate & deduplicate initial project members if provided
  let initialMembers = [];
  if (Array.isArray(projectData.members) && projectData.members.length > 0) {
    const memberIds = projectData.members.map((m) => m.employeeId);
    const activeEmployees = await Employee.find({
      _id: { $in: memberIds },
      status: 'Active',
      isDeleted: false
    }).select('_id departmentId').lean();

    if (activeEmployees.length !== new Set(memberIds.map(String)).size) {
      throw new ApiError(400, 'One or more assigned employees do not exist or are not active');
    }
    if (scope === 'department') {
      const crossDept = activeEmployees.some((e) => String(e.departmentId) !== actorDepartmentId);
      if (crossDept) {
        throw new ApiError(403, 'Cannot assign employees from another department');
      }
    }

    const uniqueMemberMap = new Map();
    for (const m of projectData.members) {
      uniqueMemberMap.set(String(m.employeeId), {
        employeeId: m.employeeId,
        projectRole: m.projectRole || 'Developer',
        customHourlyRatePaisa: m.customHourlyRatePaisa || 0,
        joinedAt: new Date()
      });
    }
    initialMembers = Array.from(uniqueMemberMap.values());
  }

  const assignmentHistory = [];
  if (projectData.teamId) {
    assignmentHistory.push({
      action: 'team_assigned',
      teamId: projectData.teamId,
      previousTeamId: null,
      changedBy: user._id,
      reason: 'Initial squad assignment upon project creation',
      timestamp: new Date()
    });
  }

  const project = await Project.create({
    ...projectData,
    code: projectCode,
    currency: projectData.currency || clientExists.currency || 'PKR',
    startDate: normalizedStart,
    endDate: normalizedEnd,
    members: initialMembers,
    assignmentHistory
  });

  if (initialMembers.length > 0) {
    notifyProjectMembersAssigned({
      project,
      memberEmployeeIds: initialMembers.map((m) => m.employeeId),
      actorUser: user
    }).catch(() => {});
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Project',
    resourceId: project._id,
    description: `Created project charter "${project.name}" (${project.code})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });
  if (projectData.teamId) {
    broadcastCacheInvalidation({ entity: 'Team' });
  }

  return withManagerNames(await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: [
        { path: 'leaderId', select: 'name employeeCode email' },
        { path: 'members.employeeId', select: 'name employeeCode email' }
      ]
    })
    .populate('managerId', 'name email')
    .lean());
};

export const getProjects = async ({ query = {}, user, scope = 'all' }) => {
  const {
    page = 1,
    limit = 20,
    search,
    status,
    departmentId,
    clientId,
    teamId,
    priority,
    overdue,
    startDateFrom,
    startDateTo,
    endDateFrom,
    endDateTo,
    progressMin,
    progressMax
  } = query;
  const filter = { isDeleted: false };

  // Scope first; every filter below can only narrow it (in $and), never replace it
  const scopeFilter = await projectScopeFilter(user, scope);
  filter.$and = Object.keys(scopeFilter).length ? [scopeFilter] : [];
  const oid = (v) => typeof v === 'string' && mongoose.Types.ObjectId.isValid(v);

  if (typeof status === 'string' && status) {
    filter.status = status;
  }
  if (oid(departmentId)) filter.$and.push({ departmentId });
  if (oid(clientId)) filter.$and.push({ clientId });
  if (oid(teamId)) filter.$and.push({ teamId });
  if (typeof priority === 'string' && priority) {
    filter.priority = priority;
  }
  if (overdue === true || overdue === 'true') {
    filter.endDate = { $lt: new Date() };
    filter.status = { $nin: ['completed', 'cancelled'] };
  }
  if (startDateFrom || startDateTo) {
    filter.startDate = filter.startDate || {};
    if (startDateFrom) filter.startDate.$gte = new Date(startDateFrom);
    if (startDateTo) filter.startDate.$lte = new Date(startDateTo);
  }
  if (endDateFrom || endDateTo) {
    filter.endDate = filter.endDate || {};
    if (endDateFrom) filter.endDate.$gte = new Date(endDateFrom);
    if (endDateTo) filter.endDate.$lte = new Date(endDateTo);
  }
  if (progressMin !== undefined && progressMin !== '') {
    filter.progress = filter.progress || {};
    filter.progress.$gte = Number(progressMin);
  }
  if (progressMax !== undefined && progressMax !== '') {
    filter.progress = filter.progress || {};
    filter.progress.$lte = Number(progressMax);
  }

  if (typeof search === 'string' && search.trim()) {
    const safe = escapeRegex(search.trim());
    filter.$and.push({
      $or: [
        { name: { $regex: safe, $options: 'i' } },
        { code: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } }
      ]
    });
  }
  if (!filter.$and.length) delete filter.$and;

  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10)));
  const parsedPage = Math.max(1, parseInt(page, 10));
  const skip = (parsedPage - 1) * parsedLimit;
  const [data, total] = await Promise.all([
    Project.find(filter)
      .populate('clientId', 'name companyName currency')
      .populate('departmentId', 'name')
      .populate({
        path: 'teamId',
        select: 'name code leaderId members',
        populate: [
        { path: 'leaderId', select: 'name employeeCode email' },
        { path: 'members.employeeId', select: 'name employeeCode email' }
      ]
      })
      .populate('managerId', 'name email')
      .populate('members.employeeId', 'name employeeCode email designationId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean(),
    Project.countDocuments(filter)
  ]);
  await withManagerNames(data);

  return {
    // Members see the project, not its budget and rates
    data: canSeeFinancials(scope, user) ? data : data.map(hideProjectFinancials),
    meta: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.ceil(total / parsedLimit) || 1
    }
  };
};

/** Budget and rates go to project managers: a company-wide or department grant, or the Super Admin */
const canSeeFinancials = (scope, user) => scope === 'all' || scope === 'department' || isUserSuperAdmin(user);

export const getProjectById = async (id, { user, scope = 'all' } = {}) => {
  if (user) await assertProjectInScope(id, user, scope);
  const project = await Project.findOne({ _id: id, isDeleted: false })
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: [
        { path: 'leaderId', select: 'name employeeCode email' },
        { path: 'members.employeeId', select: 'name employeeCode email' }
      ]
    })
    .populate('managerId', 'name email')
    .populate({
      path: 'members.employeeId',
      select: 'name employeeCode email designationId',
      populate: { path: 'designationId', select: 'title' }
    })
    .populate({
      path: 'assignmentHistory.teamId',
      select: 'name code'
    })
    .populate({
      path: 'assignmentHistory.previousTeamId',
      select: 'name code'
    })
    .populate({
      path: 'assignmentHistory.changedBy',
      select: 'name email'
    })
    .lean();

  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  await withManagerNames(project);
  return user && !canSeeFinancials(scope, user) ? hideProjectFinancials(project) : project;
};

export const updateProject = async ({ id, updateData: rawUpdate, user, scope = 'all', ipAddress, userAgent }) => {
  const updateData = pickFields(rawUpdate, PROJECT_FIELDS);
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  if (scope === 'department') {
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId || String(project.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'You can only update projects within your own department');
    }
    if (updateData.departmentId && String(updateData.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'Cannot move a project to another department');
    }
    if (updateData.teamId) {
      const team = await Team.findOne({ _id: updateData.teamId, isDeleted: false }).select('departmentId').lean();
      if (!team) throw new ApiError(404, 'Selected squad/team does not exist or has been deleted');
      if (String(team.departmentId) !== String(actorEmp.departmentId)) throw new ApiError(403, 'Cannot assign a team from another department');
    }
  } else if (scope === 'own' || scope === 'team') {
    throw new ApiError(403, 'You do not have permission to edit projects');
  }
  if (updateData.teamId && scope !== 'department') {
    const team = await Team.exists({ _id: updateData.teamId, isDeleted: false });
    if (!team) throw new ApiError(404, 'Selected squad/team does not exist or has been deleted');
  }

  if (updateData.code && updateData.code.toUpperCase() !== project.code) {
    const existingCode = await Project.findOne({
      _id: { $ne: id },
      code: updateData.code.toUpperCase(),
      isDeleted: false
    });
    if (existingCode) {
      throw new ApiError(409, `Project with code "${updateData.code.toUpperCase()}" already exists`);
    }
  }

  if (updateData.clientId) {
    const client = await Client.findOne({ _id: updateData.clientId, isDeleted: false });
    if (!client) throw new ApiError(404, 'Selected client does not exist');
  }
  if (updateData.departmentId) {
    const department = await Department.findOne({ _id: updateData.departmentId, isDeleted: false });
    if (!department) throw new ApiError(404, 'Selected department does not exist');
  }
  if (updateData.managerId) {
    const manager = await User.findOne({ _id: updateData.managerId, isDeleted: { $ne: true } }).select('_id isActive').lean();
    if (!manager || manager.isActive === false) {
      throw new ApiError(400, 'Selected project manager does not exist or is inactive');
    }
  }

  const nextStart = updateData.startDate !== undefined
    ? (updateData.startDate ? normalizeToUtcMidnight(updateData.startDate) : null)
    : project.startDate;
  const nextEnd = updateData.endDate !== undefined
    ? (updateData.endDate ? normalizeToUtcMidnight(updateData.endDate) : null)
    : project.endDate;
  if (nextStart && nextEnd && nextEnd < nextStart) {
    throw new ApiError(400, 'End date cannot be earlier than start date');
  }
  if (updateData.startDate !== undefined) updateData.startDate = nextStart;
  if (updateData.endDate !== undefined) updateData.endDate = nextEnd;

  // Handle team assignment change inside generic update if teamId specified
  if (updateData.teamId !== undefined && String(updateData.teamId || '') !== String(project.teamId || '')) {
    const previousTeamId = project.teamId;
    const newTeamId = updateData.teamId || null;
    const action = newTeamId ? (previousTeamId ? 'team_transferred' : 'team_assigned') : 'team_removed';

    project.assignmentHistory.push({
      action,
      teamId: newTeamId,
      previousTeamId: previousTeamId || null,
      changedBy: user._id,
      reason: 'Team reassigned during project update',
      timestamp: new Date()
    });
  }

  const progressChanged = updateData.progressMode !== undefined && updateData.progressMode !== project.progressMode;
  Object.assign(project, updateData);
  if (updateData.code) {
    project.code = updateData.code.toUpperCase();
  }
  // Completion date follows the status
  if (updateData.status === 'completed' && !project.actualEndDate) project.actualEndDate = new Date();
  if (updateData.status && updateData.status !== 'completed') project.actualEndDate = null;
  await project.save();
  if (progressChanged && project.progressMode === 'auto') await recalculateProjectProgress(project._id);

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Project',
    resourceId: project._id,
    description: `Updated project charter details for "${project.name}" (${project.code})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });
  if (project.teamId) {
    broadcastCacheInvalidation({ entity: 'Team' });
  }

  return withManagerNames(await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: [
        { path: 'leaderId', select: 'name employeeCode email' },
        { path: 'members.employeeId', select: 'name employeeCode email' }
      ]
    })
    .populate('managerId', 'name email')
    .populate('members.employeeId', 'name employeeCode email')
    .lean());
};

export const assignProjectTeam = async ({ projectId, teamId, reason, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');
  await assertProjectInScope(project, user, scope);

  const previousTeamId = project.teamId;
  let team = null;

  if (teamId) {
    team = await Team.findOne({ _id: teamId, isDeleted: false }).populate('leaderId', 'name email userId');
    if (!team) throw new ApiError(404, 'Selected team does not exist or has been deleted');
    if (scope === 'department' && String(team.departmentId) !== String(project.departmentId)) {
      throw new ApiError(403, 'Cannot assign a team from another department');
    }
  }

  if (String(previousTeamId || '') === String(teamId || '')) {
    return project;
  }

  const action = teamId ? (previousTeamId ? 'team_transferred' : 'team_assigned') : 'team_removed';

  project.teamId = teamId || null;
  project.assignmentHistory.push({
    action,
    teamId: teamId || null,
    previousTeamId: previousTeamId || null,
    changedBy: user._id,
    reason: reason || '',
    timestamp: new Date()
  });

  await project.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Project',
    resourceId: project._id,
    description: `${action.replace('_', ' ').toUpperCase()} on project "${project.name}" (${project.code})`,
    ipAddress,
    userAgent
  });

  // Notify team leader if assigned
  if (team && team.leaderId) {
    const leaderUserId = team.leaderId.userId || team.leaderId._id;
    if (leaderUserId) {
      await notify({
        userId: leaderUserId,
        type: 'project',
        title: `Squad Assigned to Project: ${project.name}`,
        message: `Your squad "${team.name}" has been assigned to project "${project.name}" (${project.code}).`,
        link: `/projects`,
        metadata: { projectId: project._id, teamId: team._id }
      }).catch(() => {});
    }
  }

  broadcastCacheInvalidation({ entity: 'Project' });
  broadcastCacheInvalidation({ entity: 'Team' });

  return withManagerNames(await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: [
        { path: 'leaderId', select: 'name employeeCode email' },
        { path: 'members.employeeId', select: 'name employeeCode email' }
      ]
    })
    .populate('managerId', 'name email')
    .populate('members.employeeId', 'name employeeCode email')
    .lean());
};

export const archiveProject = async ({ id, reason, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');
  await assertProjectInScope(project, user, scope);

  project.statusBeforeArchive = project.status === 'archived' ? project.statusBeforeArchive : project.status;
  project.status = 'archived';
  await project.save();
  await closeProjectLooseEnds(project._id);

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Project',
    resourceId: project._id,
    description: `Archived project charter "${project.name}" (${project.code}). Reason: ${reason || 'N/A'}`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });
  return { message: `Project "${project.name}" archived successfully` };
};

export const restoreProject = async ({ id, reason, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');
  await assertProjectInScope(project, user, scope);
  if (project.status !== 'archived') throw new ApiError(400, 'Only an archived project can be restored');

  // Back to where it was before archiving (older archives come back as active)
  project.status = project.statusBeforeArchive && project.statusBeforeArchive !== 'archived' ? project.statusBeforeArchive : 'active';
  project.statusBeforeArchive = null;
  await project.save();
  await RecurringTaskToggle(project._id, true);

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Project',
    resourceId: project._id,
    description: `Restored archived project "${project.name}" (${project.code}). Reason: ${reason || 'N/A'}`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });
  return { message: `Project "${project.name}" restored to active status` };
};

export const recalculateProjectProgress = async (projectId) => {
  const targetProjectId = projectId?._id || projectId;
  const project = await Project.findOne({ _id: targetProjectId, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');
  // A manually tracked project keeps the figure its manager set
  if (project.progressMode === 'manual') return { progress: project.progress, manual: true };

  let totalTasks = 0;
  let completedTasks = 0;

  if (Project.db.models.Task) {
    // Cancelled work is out of scope, so it neither counts as done nor holds progress back
    [totalTasks, completedTasks] = await Promise.all([
      Project.db.models.Task.countDocuments({ projectId: targetProjectId, isDeleted: false, status: { $ne: 'cancelled' } }),
      Project.db.models.Task.countDocuments({ projectId: targetProjectId, isDeleted: false, status: 'completed' })
    ]);
  }

  // Zero-division safety: exactly 0 if totalTasks is 0
  const calculatedProgress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
  project.progress = calculatedProgress;
  await project.save();

  broadcastCacheInvalidation({ entity: 'Project' });
  return { progress: calculatedProgress, totalTasks, completedTasks };
};

export const deleteProject = async ({ id, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  await assertProjectInScope(project, user, scope);
  // Approved time is payroll and billing history: such a project is archived, not deleted
  const approvedTime = await Timesheet.exists({ projectId: project._id, status: 'approved', isDeleted: false });
  if (approvedTime) {
    throw new ApiError(400, 'This project has approved time logged against it. Archive it instead of deleting it.');
  }

  project.isDeleted = true;
  await project.save();
  await closeProjectLooseEnds(project._id, { deleted: true });

  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Project',
    resourceId: project._id,
    description: `Soft-deleted project "${project.name}" (${project.code})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });
  return { message: 'Project deleted successfully' };
};

// =========================================================================
// ROW 22.2: PROJECT MEMBERS ASSIGNMENT SERVICES
// =========================================================================

export const assignProjectMembers = async ({ projectId, members, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }
  await assertProjectInScope(project, user, scope);

  // Verify all employee IDs exist and still work here
  const employeeIds = [...new Set(members.map((m) => String(m.employeeId)))];
  const found = await Employee.find({
    _id: { $in: employeeIds },
    isDeleted: false,
    status: { $nin: ['Resigned', 'Terminated', 'Suspended'] }
  }).select('_id departmentId').lean();

  if (found.length !== employeeIds.length) {
    throw new ApiError(400, 'One or more assigned employees do not exist or no longer work here');
  }
  if (scope === 'department' && found.some((e) => String(e.departmentId) !== String(project.departmentId))) {
    throw new ApiError(403, 'Cannot assign employees from another department');
  }

  // De-duplicate assigned members
  const uniqueMemberMap = new Map();
  for (const m of members) {
    uniqueMemberMap.set(m.employeeId.toString(), {
      employeeId: m.employeeId,
      projectRole: m.projectRole || 'Developer',
      customHourlyRatePaisa: m.customHourlyRatePaisa || 0,
      joinedAt: m.joinedAt || new Date()
    });
  }

  project.members = Array.from(uniqueMemberMap.values());
  await project.save();

  notifyProjectMembersAssigned({
    project,
    memberEmployeeIds: employeeIds,
    actorUser: user
  }).catch(() => {});

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Project',
    resourceId: project._id,
    description: `Assigned ${project.members.length} team member(s) to project "${project.name}" (${project.code})`,
    ipAddress,
    userAgent
  });

  return withManagerNames(await Project.findById(project._id)
    .populate('members.employeeId', 'name employeeCode email designationId')
    .lean());
};

/**
 * What archiving or deleting a project switches off: its recurring task templates stop, its
 * unsent time (draft, rejected) is voided, and submitted time is sent back so the approval
 * queue does not keep an entry nobody can act on.
 */
export const closeProjectLooseEnds = async (projectId, { deleted = false } = {}) => {
  await RecurringTaskToggle(projectId, false);
  await Timesheet.updateMany(
    { projectId, isDeleted: false, status: { $in: ['draft', 'rejected'] } },
    { $set: { isDeleted: true } }
  );
  await Timesheet.updateMany(
    { projectId, isDeleted: false, status: 'submitted' },
    { $set: { status: 'rejected', rejectionReason: deleted ? 'The project was deleted' : 'The project was archived' } }
  );
};

/** Pauses or resumes a project's recurring task templates (they live on Task documents) */
const RecurringTaskToggle = async (projectId, active) => {
  await Task.updateMany(
    { projectId, isRecurring: true, isDeleted: false },
    { $set: { 'recurrence.paused': !active } }
  ).catch(() => {});
};

// =========================================================================
// ROW 22.3: TIMESHEET ENTRY & DAILY 24H CAP SERVICES
// =========================================================================

export const logTimeEntry = async ({ employeeId, projectId, taskId = null, date, hours, taskDescription, isBillable = true, user, ipAddress, userAgent }) => {
  const targetDate = normalizeToUtcMidnight(date);

  // A timesheet records work already done: today or earlier only
  if (isFutureWorkDate(targetDate)) {
    throw new ApiError(400, 'You can only log time for today or earlier days');
  }

  // 1. Verify project exists and is active
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Selected project does not exist');
  }
  if (project.status === 'completed' || project.status === 'archived') {
    throw new ApiError(400, `Cannot log time to a ${project.status} project`);
  }
  // Nobody pays for a non-billable project, so its hours are never billable utilization
  if (project.billingType === 'non_billable') isBillable = false;
  if (taskId) {
    const linkedTask = await Task.findOne({ _id: taskId, projectId, isDeleted: false }).select('_id').lean();
    if (!linkedTask) {
      throw new ApiError(400, 'Selected task does not belong to the specified project');
    }
  }

  // 2. Invariant Check: Member Roster Isolation (Row 22.2)
  const isSuperAdmin = isUserSuperAdmin(user);
  let isMember = project.members.some((m) => m.employeeId?.toString() === employeeId.toString());

  if (!isMember && project.teamId) {
    // Someone removed from the team (member status inactive) no longer logs time through it
    const isTeamMember = await Team.exists({
      _id: project.teamId,
      status: 'active',
      $or: [
        { leaderId: employeeId },
        { members: { $elemMatch: { employeeId, status: 'active' } } }
      ],
      isDeleted: false
    });
    if (isTeamMember) isMember = true;
  }

  if (!isMember && taskId) {
    const isTaskAssignee = await Task.exists({
      _id: taskId,
      projectId,
      assigneeIds: employeeId,
      isDeleted: false
    });
    if (isTaskAssignee) isMember = true;
  }

  if (!isMember && !isSuperAdmin) {
    throw new ApiError(403, 'You are not assigned to this project and cannot log time to it');
  }

  // 3. Invariant Check: Daily 24.0 Hour Cumulative Ceiling across all projects
  const existingEntriesForDay = await Timesheet.find({
    employeeId,
    date: targetDate,
    isDeleted: false
  }).lean();

  // Every other entry that day counts, except the one this call replaces (same project and task)
  const sameSlot = (entry) =>
    entry.projectId.toString() === projectId.toString() && String(entry.taskId || '') === String(taskId || '');
  const otherProjectsHours = existingEntriesForDay
    .filter((entry) => !sameSlot(entry))
    .reduce((sum, entry) => sum + entry.hours, 0);

  const totalCalculatedHours = otherProjectsHours + hours;
  if (totalCalculatedHours > 24.0) {
    throw new ApiError(
      400,
      `Daily logged time across all projects cannot exceed 24.0 hours (attempted total: ${totalCalculatedHours.toFixed(2)}h)`
    );
  }

  // 4. Calculate ISO week & Monday start
  const weekNumber = getIsoWeekString(targetDate);
  const weekStartDate = getMondayOfWeek(targetDate);

  // 5. Upsert the entry for (employee, project, task, day): a different task is its own entry
  let timesheet = await Timesheet.findOne({
    employeeId,
    projectId,
    taskId: taskId || null,
    date: targetDate,
    isDeleted: false
  });

  if (timesheet) {
    if (timesheet.status === 'approved') {
      throw new ApiError(400, 'Approved timesheets are locked and cannot be modified');
    }
    if (timesheet.status === 'submitted') {
      throw new ApiError(400, 'This entry is waiting for approval. Ask your manager to reject it if it needs a change.');
    }
    timesheet.hours = hours;
    timesheet.taskId = taskId;
    timesheet.taskDescription = taskDescription;
    timesheet.isBillable = isBillable;
    timesheet.status = 'draft'; // reset to draft on modification
    await timesheet.save();
  } else {
    timesheet = await Timesheet.create({
      employeeId,
      projectId,
      taskId,
      date: targetDate,
      weekNumber,
      weekStartDate,
      hours,
      taskDescription,
      isBillable,
      status: 'draft'
    });
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'LOG_TIME',
    resource: 'Timesheet',
    resourceId: timesheet._id,
    description: `Logged ${hours}h on project "${project.code}" for ${targetDate.toISOString().slice(0, 10)}`,
    ipAddress,
    userAgent
  });

  return await Timesheet.findById(timesheet._id)
    .populate('projectId', 'name code billingType')
    .lean();
};

export const getMyWeeklyTimesheets = async ({ employeeId, weekStartDate }) => {
  const monday = getMondayOfWeek(weekStartDate);
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000 + (23 * 60 + 59) * 60 * 1000 + 999);

  const timesheets = await Timesheet.find({
    employeeId,
    date: { $gte: monday, $lte: sunday },
    isDeleted: false
  })
    .populate('projectId', 'name code billingType')
    .populate('taskId', 'title taskCode status')
    .sort({ date: 1 })
    .lean();

  return {
    weekStartDate: monday,
    weekNumber: getIsoWeekString(monday),
    entries: timesheets
  };
};

export const updateTimesheet = async ({ id, updateData, user, ipAddress, userAgent }) => {
  const timesheet = await Timesheet.findOne({ _id: id, isDeleted: false });
  if (!timesheet) {
    throw new ApiError(404, 'Timesheet entry not found');
  }

  // Invariant Check 1: Approved timesheet immutability
  if (timesheet.status === 'approved') {
    throw new ApiError(400, 'Approved timesheets are locked and cannot be modified');
  }

  // Invariant Check 2: Ownership validation (Anti-IDOR)
  const isSuperAdmin = isUserSuperAdmin(user) || user?.isSuperAdmin;
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id').lean();
  const isOwner = actorEmployee && timesheet.employeeId.toString() === actorEmployee._id.toString();
  if (!isOwner && !isSuperAdmin) {
    throw new ApiError(403, 'You are not authorized to modify another employee\'s timesheet entry');
  }

  // A submitted entry is with the approver: the hours they see must not change under them
  if (timesheet.status === 'submitted') {
    throw new ApiError(400, 'This entry is waiting for approval. Ask your manager to reject it if it needs a change.');
  }

  // Only these fields are the owner's to change; status, approver, employee and project are not
  updateData = Object.fromEntries(
    Object.entries(updateData || {}).filter(([k, v]) => ['hours', 'taskDescription', 'isBillable', 'date', 'taskId'].includes(k) && v !== undefined)
  );
  if (updateData.isBillable) {
    const entryProject = await Project.findById(timesheet.projectId).select('billingType').lean();
    if (entryProject?.billingType === 'non_billable') updateData.isBillable = false;
  }
  if (updateData.taskId) {
    if (!mongoose.Types.ObjectId.isValid(String(updateData.taskId))) throw new ApiError(400, 'Selected task is not valid');
    const linkedTask = await Task.exists({ _id: updateData.taskId, projectId: timesheet.projectId, isDeleted: false });
    if (!linkedTask) throw new ApiError(400, 'Selected task does not belong to this entry\'s project');
  }
  if (updateData.date && Number.isNaN(new Date(updateData.date).getTime())) {
    throw new ApiError(400, 'Invalid calendar date format');
  }

  // Invariant Check 3: Daily 24h cap on target date (handles date shift or hours update)
  const targetDate = updateData.date ? normalizeToUtcMidnight(updateData.date) : timesheet.date;
  if (updateData.date && isFutureWorkDate(targetDate)) {
    throw new ApiError(400, 'You can only log time for today or earlier days');
  }

  // One live entry per task and day: moving onto a slot that is already taken would collide
  const targetTaskId = updateData.taskId !== undefined ? updateData.taskId || null : timesheet.taskId;
  const slotTaken = await Timesheet.exists({
    _id: { $ne: timesheet._id },
    employeeId: timesheet.employeeId,
    projectId: timesheet.projectId,
    taskId: targetTaskId,
    date: targetDate,
    isDeleted: false
  });
  if (slotTaken) {
    throw new ApiError(409, 'You already have an entry for this task on that day. Edit that entry instead.');
  }
  const targetHours = updateData.hours !== undefined ? updateData.hours : timesheet.hours;
  const dateChanged = updateData.date && normalizeToUtcMidnight(updateData.date).getTime() !== timesheet.date.getTime();
  const hoursChanged = updateData.hours !== undefined && updateData.hours !== timesheet.hours;

  if (hoursChanged || dateChanged) {
    const existingEntries = await Timesheet.find({
      employeeId: timesheet.employeeId,
      date: targetDate,
      _id: { $ne: timesheet._id },
      isDeleted: false
    }).lean();

    const otherHours = existingEntries.reduce((sum, e) => sum + e.hours, 0);
    if (otherHours + targetHours > 24.0) {
      throw new ApiError(
        400,
        `Daily logged time across all projects cannot exceed 24.0 hours (attempted: ${(otherHours + targetHours).toFixed(2)}h)`
      );
    }
  }

  if (updateData.date) {
    updateData.date = targetDate;
    updateData.weekStartDate = getMondayOfWeek(targetDate);
    updateData.weekNumber = getIsoWeekString(targetDate);
  }

  Object.assign(timesheet, updateData);
  if (timesheet.status === 'rejected') {
    timesheet.status = 'draft'; // re-editing resets rejected to draft
  }
  await timesheet.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Timesheet',
    resourceId: timesheet._id,
    description: `Updated timesheet entry ${timesheet._id}`,
    ipAddress,
    userAgent
  });

  return await Timesheet.findById(timesheet._id).populate('projectId', 'name code billingType').populate('taskId', 'title taskCode status').lean();
};

export const deleteTimesheet = async ({ id, user, ipAddress, userAgent }) => {
  const timesheet = await Timesheet.findOne({ _id: id, isDeleted: false });
  if (!timesheet) {
    throw new ApiError(404, 'Timesheet entry not found');
  }

  // Invariant Check 1: Approved timesheet immutability
  if (timesheet.status === 'approved') {
    throw new ApiError(400, 'Approved timesheets are locked and cannot be deleted');
  }
  if (timesheet.status === 'submitted') {
    throw new ApiError(400, 'This entry is waiting for approval. Ask your manager to reject it before removing it.');
  }

  // Invariant Check 2: Ownership validation (Anti-IDOR)
  const isSuperAdmin = isUserSuperAdmin(user) || user?.isSuperAdmin;
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id').lean();
  const isOwner = actorEmployee && timesheet.employeeId.toString() === actorEmployee._id.toString();
  if (!isOwner && !isSuperAdmin) {
    throw new ApiError(403, 'You are not authorized to delete another employee\'s timesheet entry');
  }

  timesheet.isDeleted = true;
  await timesheet.save();
  if (timesheet.taskId) await rollupTaskActualHours(timesheet.taskId);

  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Timesheet',
    resourceId: timesheet._id,
    description: `Deleted timesheet entry ${timesheet._id}`,
    ipAddress,
    userAgent
  });

  return { message: 'Timesheet entry deleted successfully' };
};

// =========================================================================
// ROW 22.4: TIMESHEET SUBMISSION & APPROVAL WORKFLOW SERVICES
// =========================================================================

export const submitWeekTimesheets = async ({ employeeId, weekStartDate, user, ipAddress, userAgent }) => {
  const monday = getMondayOfWeek(weekStartDate);
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000 + (23 * 60 + 59) * 60 * 1000 + 999);

  const draftEntries = await Timesheet.find({
    employeeId,
    date: { $gte: monday, $lte: sunday },
    status: { $in: ['draft', 'rejected'] },
    isDeleted: false
  });

  if (draftEntries.length === 0) {
    throw new ApiError(400, 'No draft timesheet entries found for this calendar week to submit');
  }
  const futureDays = [...new Set(draftEntries.filter((e) => isFutureWorkDate(e.date)).map((e) => e.date.toISOString().slice(0, 10)))];
  if (futureDays.length) {
    throw new ApiError(400, `Remove or move the entries dated after today (${futureDays.join(', ')}) before submitting this week`);
  }

  const submittedAt = new Date();
  await Timesheet.updateMany(
    {
      _id: { $in: draftEntries.map((e) => e._id) }
    },
    {
      $set: {
        status: 'submitted',
        submittedAt
      }
    }
  );

  // Notify Employee's Manager
  const employee = await Employee.findById(employeeId).populate('managerId');
  if (employee?.managerId?.userId) {
    await notify(employee.managerId.userId, {
      type: 'project',
      title: 'Timesheet Submitted for Review',
      body: `${employee.name} submitted timesheets for week starting ${monday.toISOString().slice(0, 10)}.`,
      link: '/timesheets/approvals'
    }).catch(() => {});
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'SUBMIT_TIMESHEET',
    resource: 'Timesheet',
    resourceId: draftEntries[0]._id,
    description: `Submitted ${draftEntries.length} timesheet entry/entries for week ${getIsoWeekString(monday)}`,
    ipAddress,
    userAgent
  });

  return {
    message: `Successfully submitted ${draftEntries.length} timesheet entry/entries for approval`,
    submittedCount: draftEntries.length,
    weekNumber: getIsoWeekString(monday)
  };
};

/**
 * Employee ids whose entries the approver may decide (null = everyone), narrowed by optional
 * departmentId/employeeId filters that never widen it. Shared by the pending and decided lists.
 */
const approverEmployeeIds = async ({ departmentId, employeeId }, user, scope) => {
  // Whose entries the approver may decide: the same people decideTimesheet accepts
  let allowed = null; // null = everyone (company-wide grant)
  if (scope !== 'all') {
    const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id departmentId').lean();
    if (!actorEmployee) {
      allowed = [];
    } else if (scope === 'department') {
      allowed = actorEmployee.departmentId
        ? (await Employee.find({ departmentId: actorEmployee.departmentId, isDeleted: false }).select('_id').lean()).map((e) => String(e._id))
        : [];
    } else {
      // team: direct reports plus active members of active teams they lead
      const reports = await Employee.find({ managerId: actorEmployee._id, isDeleted: false }).select('_id').lean();
      const led = await Team.find({ leaderId: actorEmployee._id, status: 'active', isDeleted: false }).select('members').lean();
      allowed = [
        ...reports.map((r) => String(r._id)),
        ...led.flatMap((t) => (t.members || []).filter((m) => m.status !== 'inactive').map((m) => String(m.employeeId)))
      ];
    }
    // Never their own entries: they cannot decide them anyway
    allowed = allowed.filter((id) => id !== String(actorEmployee?._id));
  }

  // Filters narrow the allowed set; they never widen it
  let wanted = null;
  if (typeof departmentId === 'string' && mongoose.Types.ObjectId.isValid(departmentId)) {
    wanted = (await Employee.find({ departmentId, isDeleted: false }).select('_id').lean()).map((e) => String(e._id));
  }
  if (typeof employeeId === 'string' && mongoose.Types.ObjectId.isValid(employeeId)) {
    wanted = wanted ? wanted.filter((id) => id === employeeId) : [employeeId];
  }
  const ids = allowed && wanted ? wanted.filter((id) => allowed.includes(id)) : allowed || wanted;
  return ids ? [...new Set(ids)].map((id) => new mongoose.Types.ObjectId(id)) : null;
};

const EMPLOYEE_CARD_POPULATE = {
  path: 'employeeId',
  select: 'name employeeCode email designationId departmentId',
  populate: [{ path: 'designationId', select: 'title' }, { path: 'departmentId', select: 'name' }]
};

export const getPendingTimesheets = async ({ query = {}, user, scope = 'team' }) => {
  const { page = 1, limit = 20 } = query;
  const filter = { status: 'submitted', isDeleted: false };
  const ids = await approverEmployeeIds(query, user, scope);
  if (ids) filter.employeeId = { $in: ids };

  const skip = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
  const [data, total] = await Promise.all([
    Timesheet.find(filter)
      .populate(EMPLOYEE_CARD_POPULATE)
      .populate('projectId', 'name code billingType')
      .populate('taskId', 'title taskCode status')
      .sort({ date: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10))
      .lean(),
    Timesheet.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
      pages: Math.ceil(total / parseInt(limit, 10)) || 1
    }
  };
};

/**
 * Entries already approved or rejected, for the same people the approver's pending queue shows.
 * Rows decided before decidedBy existed fall back to approvedAt/updatedAt in the sort.
 */
export const getDecidedTimesheets = async ({ query = {}, user, scope = 'team' }) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit, 10) || 20));
  const status = ['approved', 'rejected'].includes(query.status) ? query.status : 'all';
  const filter = { status: status === 'all' ? { $in: ['approved', 'rejected'] } : status, isDeleted: false };
  const ids = await approverEmployeeIds(query, user, scope);
  if (ids) filter.employeeId = { $in: ids };
  const validDay = (v) => (typeof v === 'string' && !Number.isNaN(new Date(v).getTime()) ? v : null);
  if (validDay(query.from) || validDay(query.to)) {
    filter.date = {};
    if (validDay(query.from)) filter.date.$gte = normalizeToUtcMidnight(query.from);
    if (validDay(query.to)) filter.date.$lte = new Date(normalizeToUtcMidnight(query.to).getTime() + 86400000 - 1);
  }

  const [data, total] = await Promise.all([
    Timesheet.find(filter)
      .populate(EMPLOYEE_CARD_POPULATE)
      .populate('projectId', 'name code billingType currency')
      .populate('taskId', 'title taskCode')
      .populate('decidedBy', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ decidedAt: -1, approvedAt: -1, updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Timesheet.countDocuments(filter)
  ]);

  return { data, meta: { total, page, limit, pages: Math.ceil(total / limit) || 1 } };
};

/**
 * Recomputes and updates Task.actualHours based on all approved timesheet entries linked to it.
 */
export const rollupTaskActualHours = async (taskId) => {
  if (!taskId) return 0;
  const agg = await Timesheet.aggregate([
    { $match: { taskId: new mongoose.Types.ObjectId(taskId), status: 'approved', isDeleted: false } },
    { $group: { _id: null, totalHours: { $sum: '$hours' } } }
  ]);
  const total = Number((agg[0]?.totalHours || 0).toFixed(2));
  await Task.updateOne({ _id: taskId }, { $set: { actualHours: total } });
  return total;
};

export const decideTimesheet = async ({ id, decision, rejectionReason, user, scope = 'team', ipAddress, userAgent }) => {
  const timesheet = await Timesheet.findOne({ _id: id, isDeleted: false });
  if (!timesheet) {
    throw new ApiError(404, 'Timesheet not found');
  }

  if (timesheet.status === 'approved') {
    throw new ApiError(400, 'Timesheet is already approved and locked');
  }

  // 1. Invariant Check: Segregation of Duties (No Self-Approval) — before the HR guard so the precise reason is returned
  // (The Super Admin approves their own timesheets — nobody sits above them)
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false });
  if (!isUserSuperAdmin(user) && actorEmployee && actorEmployee._id.toString() === timesheet.employeeId.toString()) {
    throw new ApiError(403, 'You cannot approve or reject your own timesheet submission');
  }

  await assertSuperAdminIfApplicantIsHR(timesheet.employeeId, user, 'timesheet submission');

  // 2. Invariant Check: Department / Reporting Hierarchy Scope for non-Admin/HR
  const hasElevatedAccess = user?.roles?.some((r) =>
    typeof r === 'string'
      ? r === 'Super Admin' || r === 'HR Manager'
      : r?.name === 'Super Admin' || r?.name === 'HR Manager'
  ) || scope === 'all';

  if (!hasElevatedAccess) {
    const targetEmployee = await Employee.findById(timesheet.employeeId).lean();
    if (!targetEmployee) {
      throw new ApiError(404, 'Subordinate employee record not found');
    }
    const isDirectReport = actorEmployee && targetEmployee.managerId?.toString() === actorEmployee._id.toString();
    const isSameDepartment = actorEmployee?.departmentId && targetEmployee.departmentId?.toString() === actorEmployee.departmentId.toString();

    let isTeamMember = false;
    if (actorEmployee) {
      // Only a live team, with the person still an active member, gives its leader approval rights
      isTeamMember = await Team.exists({
        leaderId: actorEmployee._id,
        status: 'active',
        members: { $elemMatch: { employeeId: targetEmployee._id, status: 'active' } },
        isDeleted: false
      });
    }

    if (scope === 'department') {
      if (!isSameDepartment) {
        throw new ApiError(403, 'You do not have authorization to decide timesheets outside your department');
      }
    } else {
      if (!isDirectReport && !isTeamMember) {
        throw new ApiError(403, 'You do not have authorization to decide timesheets outside your assigned team or direct reports');
      }
    }
  }

  // Only an entry the employee has sent in can be decided: a draft is still theirs to change
  if (timesheet.status !== 'submitted') {
    throw new ApiError(400, `Only submitted entries can be decided; this one is ${timesheet.status}.`);
  }

  if (decision === 'approved') {
    timesheet.status = 'approved';
    timesheet.approvedBy = user._id;
    timesheet.approvedAt = new Date();
    timesheet.rejectionReason = '';
  } else if (decision === 'rejected') {
    timesheet.status = 'rejected';
    timesheet.rejectionReason = rejectionReason || 'Rejected by manager';
    timesheet.approvedBy = null;
    timesheet.approvedAt = null;
  } else {
    throw new ApiError(400, 'Invalid decision. Must be "approved" or "rejected"');
  }
  timesheet.decidedBy = user._id;
  timesheet.decidedAt = new Date();

  await timesheet.save();

  // Automatic actualHours rollup into linked task
  if (timesheet.taskId) {
    await rollupTaskActualHours(timesheet.taskId);
  }

  // Notify Employee
  const employee = await Employee.findById(timesheet.employeeId);
  if (employee?.userId) {
    await notify(employee.userId, {
      type: 'project',
      title: `Timesheet ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
      body: `Your timesheet entry for ${timesheet.date.toISOString().slice(0, 10)} was ${decision}.${decision === 'rejected' ? ` Reason: ${timesheet.rejectionReason}` : ''}`,
      link: '/timesheets/my'
    }).catch(() => {});
  }

  await recordAuditLog({
    actorId: user._id,
    action: decision === 'approved' ? 'APPROVE_TIMESHEET' : 'REJECT_TIMESHEET',
    resource: 'Timesheet',
    resourceId: timesheet._id,
    description: `Marked timesheet entry ${timesheet._id} as ${decision}`,
    ipAddress,
    userAgent
  });

  return await Timesheet.findById(timesheet._id)
    .populate('employeeId', 'name employeeCode email')
    .populate('projectId', 'name code')
    .populate('taskId', 'title taskCode status')
    .populate('approvedBy', 'name email')
    .lean();
};

export const batchDecideTimesheets = async ({ ids = [], decision, rejectionReason, user, scope = 'team', ipAddress, userAgent }) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new ApiError(400, 'At least one timesheet entry must be selected');
  }

  const timesheets = await Timesheet.find({ _id: { $in: ids }, isDeleted: false });
  if (timesheets.length === 0) {
    throw new ApiError(404, 'No active timesheets found matching the provided IDs');
  }

  // Check if any already approved
  const alreadyApproved = timesheets.filter((t) => t.status === 'approved');
  if (alreadyApproved.length > 0) {
    throw new ApiError(400, 'One or more selected timesheets are already approved and locked');
  }

  // Invariant Check 1: Segregation of Duties (No Self-Approval)
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false });
  if (actorEmployee && !isUserSuperAdmin(user)) {
    const selfAssigned = timesheets.find((t) => t.employeeId.toString() === actorEmployee._id.toString());
    if (selfAssigned) {
      throw new ApiError(403, 'You cannot approve or reject your own timesheet submission');
    }
  }

  // Invariant Check 2: Department / Reporting Hierarchy Scope for non-Admin/HR
  const hasElevatedAccess = user?.roles?.some((r) =>
    typeof r === 'string'
      ? r === 'Super Admin' || r === 'HR Manager'
      : r?.name === 'Super Admin' || r?.name === 'HR Manager'
  ) || scope === 'all';

  if (!hasElevatedAccess) {
    let teamMemberEmpIds = new Set();
    if (actorEmployee) {
      const ledTeams = await Team.find({ leaderId: actorEmployee._id, status: 'active', isDeleted: false }).select('members').lean();
      for (const t of ledTeams) {
        (t.members || []).filter((m) => m.status !== 'inactive').forEach((m) => teamMemberEmpIds.add(m.employeeId.toString()));
      }
    }

    const uniqueEmployeeIds = [...new Set(timesheets.map((t) => t.employeeId.toString()))];
    const targetEmployees = await Employee.find({ _id: { $in: uniqueEmployeeIds } }).lean();
    for (const targetEmployee of targetEmployees) {
      const targetEmpIdStr = targetEmployee._id.toString();
      const isDirectReport = actorEmployee && targetEmployee.managerId?.toString() === actorEmployee._id.toString();
      const isTeamMember = teamMemberEmpIds.has(targetEmpIdStr);
      const isSameDepartment = actorEmployee?.departmentId && targetEmployee.departmentId?.toString() === actorEmployee.departmentId.toString();

      if (scope === 'department') {
        if (!isSameDepartment) {
          throw new ApiError(403, 'You do not have authorization to decide timesheets outside your department');
        }
      } else {
        if (!isDirectReport && !isTeamMember) {
          throw new ApiError(403, 'You do not have authorization to decide timesheets outside your assigned team or direct reports');
        }
      }
    }
  }

  const notSubmitted = timesheets.filter((t) => t.status !== 'submitted');
  if (notSubmitted.length > 0) {
    throw new ApiError(400, `${notSubmitted.length} selected entr${notSubmitted.length === 1 ? 'y has' : 'ies have'} not been submitted, so cannot be decided.`);
  }

  const timesheetIds = timesheets.map((t) => t._id);
  const now = new Date();

  if (decision === 'approved') {
    await Timesheet.updateMany(
      { _id: { $in: timesheetIds } },
      {
        $set: {
          status: 'approved',
          approvedBy: user._id,
          approvedAt: now,
          decidedBy: user._id,
          decidedAt: now,
          rejectionReason: ''
        }
      }
    );
  } else if (decision === 'rejected') {
    await Timesheet.updateMany(
      { _id: { $in: timesheetIds } },
      {
        $set: {
          status: 'rejected',
          rejectionReason: rejectionReason || 'Rejected by manager',
          approvedBy: null,
          approvedAt: null,
          decidedBy: user._id,
          decidedAt: now
        }
      }
    );
  } else {
    throw new ApiError(400, 'Invalid decision. Must be "approved" or "rejected"');
  }

  // Recalculate actual hours for all affected tasks
  const affectedTaskIds = [...new Set(timesheets.map((t) => t.taskId).filter(Boolean).map((id) => id.toString()))];
  for (const taskId of affectedTaskIds) {
    await rollupTaskActualHours(taskId);
  }

  // Group by employee and notify
  const uniqueEmployeeIds = [...new Set(timesheets.map((t) => t.employeeId.toString()))];
  const employees = await Employee.find({ _id: { $in: uniqueEmployeeIds } }).select('userId name').lean();
  for (const emp of employees) {
    if (emp?.userId) {
      const count = timesheets.filter((t) => t.employeeId.toString() === emp._id.toString()).length;
      await notify(emp.userId, {
        type: 'project',
        title: `Timesheet Submissions ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
        body: `${count} timesheet entry/entries were ${decision} by manager.${decision === 'rejected' && rejectionReason ? ` Reason: ${rejectionReason}` : ''}`,
        link: '/timesheets/my'
      }).catch(() => {});
    }
  }

  // Audit log
  await recordAuditLog({
    actorId: user._id,
    action: decision === 'approved' ? 'BATCH_APPROVE_TIMESHEETS' : 'BATCH_REJECT_TIMESHEETS',
    resource: 'Timesheet',
    resourceId: timesheetIds[0],
    description: `Batch ${decision} ${timesheets.length} timesheet entry/entries`,
    ipAddress,
    userAgent
  });

  return {
    success: true,
    count: timesheets.length,
    decision,
    message: `Successfully ${decision} ${timesheets.length} timesheet entry/entries.`
  };
};

// =========================================================================
// ROW 22.5: UTILIZATION REPORT SERVICES
// =========================================================================

export const getUtilizationReport = async ({ query = {}, user, scope = 'all' }) => {
  const { startDate, endDate, departmentId } = query;
  const filter = { isDeleted: false, status: 'approved' };

  if (startDate || endDate) {
    filter.date = {};
    if (startDate) filter.date.$gte = normalizeToUtcMidnight(startDate);
    if (endDate) {
      const endD = new Date(endDate);
      filter.date.$lte = new Date(Date.UTC(endD.getUTCFullYear(), endD.getUTCMonth(), endD.getUTCDate(), 23, 59, 59, 999));
    }
  }

  // Whose hours the viewer may see; a missing employee record sees nothing (fails closed)
  let allowed = null;
  if (scope !== 'all') {
    const me = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id departmentId').lean();
    if (!me) allowed = [];
    else if (scope === 'own') allowed = [String(me._id)];
    else if (scope === 'department') {
      allowed = me.departmentId
        ? (await Employee.find({ departmentId: me.departmentId, isDeleted: false }).select('_id').lean()).map((e) => String(e._id))
        : [String(me._id)];
    } else {
      const reports = await Employee.find({ managerId: me._id, isDeleted: false }).select('_id').lean();
      const led = await Team.find({ leaderId: me._id, status: 'active', isDeleted: false }).select('members').lean();
      allowed = [String(me._id), ...reports.map((r) => String(r._id)),
        ...led.flatMap((t) => (t.members || []).filter((m) => m.status !== 'inactive').map((m) => String(m.employeeId)))];
    }
  }
  // A department filter narrows the view; it never widens it
  let ids = allowed;
  if (typeof departmentId === 'string' && mongoose.Types.ObjectId.isValid(departmentId)) {
    const inDept = (await Employee.find({ departmentId, isDeleted: false }).select('_id').lean()).map((e) => String(e._id));
    ids = allowed ? inDept.filter((id) => allowed.includes(id)) : inDept;
  }
  if (ids) filter.employeeId = { $in: [...new Set(ids)].map((id) => new mongoose.Types.ObjectId(id)) };

  const timesheets = await Timesheet.find(filter)
    .populate('employeeId', 'name employeeCode departmentId')
    .populate('projectId', 'name code billingType')
    .lean();

  // Capacity for the period: weekdays minus gazetted holidays, minus approved leave, at 8 hours a day
  const capacityFor = await buildCapacityCalculator(startDate, endDate);

  let totalBillableHours = 0;
  let totalNonBillableHours = 0;
  const employeeMap = new Map();
  const projectMap = new Map();
  const weekMap = new Map();

  for (const t of timesheets) {
    const empKey = t.employeeId?._id?.toString() || 'unknown';
    if (!employeeMap.has(empKey)) {
      employeeMap.set(empKey, {
        employeeId: t.employeeId?._id,
        name: t.employeeId?.name || 'Unknown',
        empCode: t.employeeId?.employeeCode || '-',
        billableHours: 0,
        nonBillableHours: 0,
        totalHours: 0,
        projectHours: new Map()
      });
    }

    const projKey = t.projectId?._id?.toString() || 'unknown';
    if (!projectMap.has(projKey)) {
      projectMap.set(projKey, {
        projectId: t.projectId?._id || null,
        name: t.projectId?.name || 'Unknown',
        code: t.projectId?.code || '-',
        billingType: t.projectId?.billingType || null,
        billableHours: 0,
        nonBillableHours: 0,
        totalHours: 0
      });
    }
    const weekKey = getMondayOfWeek(t.date).toISOString();
    if (!weekMap.has(weekKey)) weekMap.set(weekKey, { weekStartDate: new Date(weekKey), billableHours: 0, nonBillableHours: 0 });

    const empStats = employeeMap.get(empKey);
    const projStats = projectMap.get(projKey);
    const weekStats = weekMap.get(weekKey);
    const side = t.isBillable ? 'billableHours' : 'nonBillableHours';
    if (t.isBillable) totalBillableHours += t.hours;
    else totalNonBillableHours += t.hours;
    empStats[side] += t.hours;
    projStats[side] += t.hours;
    weekStats[side] += t.hours;
    empStats.totalHours += t.hours;
    projStats.totalHours += t.hours;
    const ph = empStats.projectHours.get(projKey) || { projectId: projStats.projectId, name: projStats.name, hours: 0 };
    ph.hours += t.hours;
    empStats.projectHours.set(projKey, ph);
  }
  const r2 = (n) => Math.round(n * 100) / 100;

  const totalLoggedHours = totalBillableHours + totalNonBillableHours;
  const overallUtilizationRate = totalLoggedHours > 0 ? Math.round((totalBillableHours / totalLoggedHours) * 10000) / 100 : 0;

  const rows = Array.from(employeeMap.values());
  const capacities = capacityFor ? await capacityFor(rows.map((r) => r.employeeId).filter(Boolean)) : null;
  const breakdown = rows.map(({ projectHours, ...emp }) => {
    const capacityHours = capacities ? capacities.get(String(emp.employeeId)) ?? null : null;
    return {
      ...emp,
      projects: [...projectHours.values()].map((p) => ({ ...p, hours: r2(p.hours) })).sort((a, b) => b.hours - a.hours),
      // Share of logged time that is billable
      utilizationRate: emp.totalHours > 0 ? Math.round((emp.billableHours / emp.totalHours) * 10000) / 100 : 0,
      // Logged time against the hours they were available (null without a date range)
      capacityHours,
      capacityRate: capacityHours ? Math.round((emp.totalHours / capacityHours) * 10000) / 100 : null
    };
  });
  const totalCapacity = capacities ? breakdown.reduce((a, r) => a + (r.capacityHours || 0), 0) : null;

  return {
    summary: {
      totalBillableHours: Math.round(totalBillableHours * 100) / 100,
      totalNonBillableHours: Math.round(totalNonBillableHours * 100) / 100,
      totalLoggedHours: Math.round(totalLoggedHours * 100) / 100,
      overallUtilizationRate,
      totalCapacityHours: totalCapacity,
      overallCapacityRate: totalCapacity ? Math.round((totalLoggedHours / totalCapacity) * 10000) / 100 : null
    },
    breakdown,
    byProject: [...projectMap.values()]
      .map((p) => ({ ...p, billableHours: r2(p.billableHours), nonBillableHours: r2(p.nonBillableHours), totalHours: r2(p.totalHours) }))
      .sort((a, b) => b.totalHours - a.totalHours),
    trend: [...weekMap.values()]
      .map((w) => ({ ...w, billableHours: r2(w.billableHours), nonBillableHours: r2(w.nonBillableHours) }))
      .sort((a, b) => a.weekStartDate - b.weekStartDate)
  };
};

/**
 * Returns a function mapping employee ids to their available hours in [start, end]:
 * weekdays minus active gazetted holidays, minus approved leave (half days count half), at 8h.
 * Null when the period is not given or longer than a year.
 */
export const buildCapacityCalculator = async (startDate, endDate) => {
  if (!startDate || !endDate) return null;
  const start = normalizeToUtcMidnight(startDate);
  const end = normalizeToUtcMidnight(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start || end - start > 370 * 86400000) return null;
  const holidays = await Holiday.find({ date: { $gte: start, $lte: end }, isActive: true, type: 'gazetted' }).select('date').lean();
  const holidaySet = new Set(holidays.map((h) => normalizeToUtcMidnight(h.date).getTime()));
  const workdays = [];
  for (let d = new Date(start); d <= end; d = new Date(d.getTime() + 86400000)) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !holidaySet.has(d.getTime())) workdays.push(d.getTime());
  }
  return async (employeeIds) => {
    const leaves = await Leave.find({
      employeeId: { $in: employeeIds },
      status: 'approved',
      startDate: { $lte: end },
      endDate: { $gte: start }
    }).select('employeeId startDate endDate halfDay').lean();
    const out = new Map(employeeIds.map((id) => [String(id), workdays.length * 8]));
    for (const l of leaves) {
      const ls = normalizeToUtcMidnight(l.startDate).getTime();
      const le = normalizeToUtcMidnight(l.endDate).getTime();
      const days = workdays.filter((t) => t >= ls && t <= le).length;
      const off = l.halfDay && l.halfDay !== 'none' ? Math.min(days, 1) * 4 : days * 8;
      const key = String(l.employeeId);
      if (out.has(key)) out.set(key, Math.max(0, out.get(key) - off));
    }
    return out;
  };
};

// =========================================================================
// ROW 22.6: PROJECT PROFITABILITY & HOURLY COST SERVICES (Super Admin Only)
// =========================================================================

export const getProjectProfitabilityReport = async ({ user, query = {} }) => {
  // Hard invariant: profitability (salary-based costs) is for the Super Admin only
  if (!isUserSuperAdmin(user)) {
    throw new ApiError(403, 'Project profitability analytics are strictly restricted to Super Admin');
  }

  const projects = await Project.find({ isDeleted: false })
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate('managerId', 'name email')
    .lean();

  if (projects.length === 0) {
    return [];
  }

  // Optional period: only approved time logged inside it
  const tsFilter = { projectId: { $in: projects.map((p) => p._id) }, status: 'approved', isDeleted: false };
  // `from`/`to` (what the page sends) or the older `startDate`/`endDate`; unparseable dates are ignored
  const validDay = (v) => (typeof v === 'string' && !Number.isNaN(new Date(v).getTime()) ? v : null);
  const periodFrom = validDay(query.from) || validDay(query.startDate);
  const periodTo = validDay(query.to) || validDay(query.endDate);
  if (periodFrom || periodTo) {
    tsFilter.date = {};
    if (periodFrom) tsFilter.date.$gte = normalizeToUtcMidnight(periodFrom);
    if (periodTo) tsFilter.date.$lte = new Date(normalizeToUtcMidnight(periodTo).getTime() + 86400000 - 1);
  }
  const allApprovedTimesheets = await Timesheet.find(tsFilter).lean();

  const uniqueEmployeeIds = [...new Set(allApprovedTimesheets.map((t) => t.employeeId.toString()))];
  const activeSalaries = await SalaryStructure.find({
    employeeId: { $in: uniqueEmployeeIds },
    status: 'active',
    isDeleted: false
  }).lean();
  const salaryMap = new Map(activeSalaries.map((s) => [s.employeeId.toString(), s]));
  const memberNames = new Map((await Employee.find({ _id: { $in: uniqueEmployeeIds } }).select('name').lean()).map((e) => [String(e._id), e.name]));

  const timesheetsByProject = new Map();
  for (const t of allApprovedTimesheets) {
    const pId = t.projectId.toString();
    if (!timesheetsByProject.has(pId)) timesheetsByProject.set(pId, []);
    timesheetsByProject.get(pId).push(t);
  }

  const round2 = (n) => Math.round(n * 100) / 100;
  const report = [];

  for (const project of projects) {
    const timesheets = timesheetsByProject.get(project._id.toString()) || [];
    const currency = project.currency || 'PKR';

    let totalLoggedHours = 0;
    let totalBillableHours = 0;
    let totalLaborCostPaisa = 0;
    let hourlyRevenuePaisa = 0;
    const memberMap = new Map();
    const monthMap = new Map();

    for (const entry of timesheets) {
      totalLoggedHours += entry.hours;
      if (entry.isBillable) totalBillableHours += entry.hours;

      // A member's own rate overrides the project rate when it is set
      let entryRevenuePaisa = 0;
      if (entry.isBillable && project.billingType === 'hourly') {
        const memberConfig = project.members.find((m) => m.employeeId?.toString() === entry.employeeId.toString());
        const billingRatePaisa = memberConfig?.customHourlyRatePaisa || project.hourlyBillingRatePaisa || 0;
        entryRevenuePaisa = Math.round(entry.hours * billingRatePaisa);
        hourlyRevenuePaisa += entryRevenuePaisa;
      }

      // Cost (spec formula): basic salary over 22 working days of 8 hours
      let entryCostPaisa = 0;
      const salary = salaryMap.get(entry.employeeId.toString());
      if (salary?.basicSalary) {
        const hourlyCostPaisa = Math.round(salary.basicSalary / (22 * 8));
        entryCostPaisa = Math.round(entry.hours * hourlyCostPaisa);
        totalLaborCostPaisa += entryCostPaisa;
      }

      // Same per-entry figures feed the member and month splits, so they sum to the totals exactly
      const empKey = entry.employeeId.toString();
      const m = memberMap.get(empKey) || { employeeId: entry.employeeId, name: memberNames.get(empKey) || 'Unknown', hours: 0, billableHours: 0, costPaisa: 0, revenuePaisa: 0 };
      m.hours += entry.hours;
      if (entry.isBillable) m.billableHours += entry.hours;
      m.costPaisa += entryCostPaisa;
      m.revenuePaisa += entryRevenuePaisa;
      memberMap.set(empKey, m);

      const month = new Date(entry.date).toISOString().slice(0, 7);
      const mo = monthMap.get(month) || { month, hours: 0, costPaisa: 0, revenuePaisa: 0 };
      mo.hours += entry.hours;
      mo.costPaisa += entryCostPaisa;
      mo.revenuePaisa += entryRevenuePaisa;
      monthMap.set(month, mo);
    }

    // Revenue by contract type: hourly bills time, fixed earns its contract as work completes, non-billable earns nothing
    let totalRevenuePaisa = 0;
    let revenueBasis = 'non_billable';
    if (project.billingType === 'hourly') {
      totalRevenuePaisa = hourlyRevenuePaisa;
      revenueBasis = 'hourly';
    } else if (project.billingType === 'fixed') {
      totalRevenuePaisa = Math.round((project.budgetPaisa || 0) * Math.min(Math.max(project.progress || 0, 0), 100) / 100);
      revenueBasis = 'contract_progress';
    }

    const monthly = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month));
    if (project.billingType === 'fixed' && totalLoggedHours > 0) {
      // Earned contract revenue spread by each month's share of hours; the last month takes the rounding remainder
      let given = 0;
      monthly.forEach((mo, i) => {
        mo.revenuePaisa = i === monthly.length - 1 ? totalRevenuePaisa - given : Math.round(totalRevenuePaisa * mo.hours / totalLoggedHours);
        given += mo.revenuePaisa;
      });
    }

    // Costs are in PKR; a margin is only meaningful when revenue is in PKR too
    const comparable = currency === 'PKR';
    const grossProfitPaisa = comparable ? totalRevenuePaisa - totalLaborCostPaisa : null;
    const profitMarginPercentage = comparable && totalRevenuePaisa > 0 ? round2((grossProfitPaisa / totalRevenuePaisa) * 100) : comparable ? 0 : null;
    const budgetBurnPercentage = comparable && project.budgetPaisa > 0 ? round2((totalLaborCostPaisa / project.budgetPaisa) * 100) : null;

    report.push({
      projectId: project._id,
      projectName: project.name,
      projectCode: project.code,
      client: project.clientId?.companyName || 'N/A',
      department: project.departmentId?.name || '',
      billingType: project.billingType,
      currency,
      revenueBasis,
      progress: project.progress || 0,
      budgetPaisa: project.budgetPaisa || 0,
      totalLoggedHours: round2(totalLoggedHours),
      totalBillableHours: round2(totalBillableHours),
      totalRevenuePaisa,
      totalLaborCostPaisa,
      grossProfitPaisa,
      profitMarginPercentage,
      budgetBurnPercentage,
      marginComparable: comparable,
      status: project.status,
      members: [...memberMap.values()]
        .map((m) => ({ ...m, hours: round2(m.hours), billableHours: round2(m.billableHours) }))
        .sort((a, b) => b.hours - a.hours),
      monthly: monthly.map((mo) => ({ ...mo, hours: round2(mo.hours) }))
    });
  }

  return report;
};

// =========================================================================
// ROW 22.7: HR TIMESHEET COMPLIANCE SERVICES
// =========================================================================

// Everyone still working, including people serving notice
const complianceEmployeeFilter = (departmentId) => {
  const empFilter = { isDeleted: false, status: { $in: ['Active', 'active', 'Probation', 'Notice'] } };
  if (typeof departmentId === 'string' && mongoose.Types.ObjectId.isValid(departmentId)) {
    empFilter.departmentId = departmentId;
  }
  return empFilter;
};

/**
 * One person's week against the compliance rule. `t` is { hours, sent, unsent } for the week.
 * Compliant = everything logged is sent (submitted/approved) and hours reach what they were available for.
 * status: on_leave (owed nothing, logged nothing) | nothing_logged (0 h) | draft_only (some entries
 * still draft/rejected) | under_hours (all sent, short of expected) | submitted (compliant).
 */
const weekCompliance = (t, expectedHours) => {
  const hasSubmitted = t.sent > 0 && t.unsent === 0;
  const deficitHours = Math.max(0, Math.round((expectedHours - t.hours) * 100) / 100);
  let status = 'submitted';
  if (expectedHours === 0 && t.hours === 0) status = 'on_leave';
  else if (t.hours === 0) status = 'nothing_logged';
  else if (!hasSubmitted) status = 'draft_only';
  else if (t.hours < expectedHours) status = 'under_hours';
  return { hasSubmitted, deficitHours, status, flagged: status !== 'submitted' && status !== 'on_leave' };
};

export const getMissingTimesheets = async ({ weekStartDate, departmentId }) => {
  const monday = getMondayOfWeek(weekStartDate);
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000 + (23 * 60 + 59) * 60 * 1000 + 999);

  const activeEmployees = await Employee.find(complianceEmployeeFilter(departmentId))
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('managerId', 'name email')
    .lean();

  // One aggregate for the whole week instead of one query per person
  const totals = await Timesheet.aggregate([
    { $match: { employeeId: { $in: activeEmployees.map((e) => e._id) }, date: { $gte: monday, $lte: sunday }, isDeleted: false } },
    {
      $group: {
        _id: '$employeeId',
        hours: { $sum: '$hours' },
        sent: { $sum: { $cond: [{ $in: ['$status', ['submitted', 'approved']] }, 1, 0] } },
        unsent: { $sum: { $cond: [{ $in: ['$status', ['draft', 'rejected']] }, 1, 0] } }
      }
    }
  ]);
  const byEmployee = new Map(totals.map((t) => [String(t._id), t]));

  // Expected hours this week: weekdays minus gazetted holidays and approved leave, at 8h a day
  const capacityFor = await buildCapacityCalculator(monday, new Date(monday.getTime() + 4 * 86400000));
  const expected = capacityFor ? await capacityFor(activeEmployees.map((e) => e._id)) : new Map();

  const missingList = [];
  const roster = [];
  for (const emp of activeEmployees) {
    const t = byEmployee.get(String(emp._id)) || { hours: 0, sent: 0, unsent: 0 };
    const expectedHours = expected.get(String(emp._id)) ?? 40;
    const { hasSubmitted, deficitHours, status, flagged } = weekCompliance(t, expectedHours);
    const row = {
      employeeId: emp._id,
      name: emp.name,
      empCode: emp.employeeCode || '-',
      department: emp.departmentId?.name || 'Unassigned',
      designation: emp.designationId?.title || 'Staff',
      manager: emp.managerId?.name || 'N/A',
      totalHoursLogged: Math.round(t.hours * 100) / 100,
      expectedHours,
      hasSubmitted,
      unsentEntries: t.unsent,
      deficitHours
    };
    roster.push({ ...row, status });
    // Missing if anything is unsent, or the week is short of the hours they were available
    if (flagged) missingList.push(row);
  }

  return {
    weekStartDate: monday,
    weekNumber: getIsoWeekString(monday),
    totalEmployees: activeEmployees.length,
    totalMissingCount: missingList.length,
    missingList,
    roster
  };
};

/**
 * Compliance rate for the last `weeks` weeks (current week included), using the same rule as
 * getMissingTimesheets, plus each person's latest submission ever.
 */
export const getComplianceTrend = async ({ weeks = 8, departmentId } = {}) => {
  const n = Math.min(26, Math.max(1, parseInt(weeks, 10) || 8));
  const DAY = 86400000;
  const thisMonday = getMondayOfWeek(new Date());
  const firstMonday = new Date(thisMonday.getTime() - (n - 1) * 7 * DAY);
  const lastSunday = new Date(thisMonday.getTime() + 7 * DAY - 1);

  const employees = await Employee.find(complianceEmployeeFilter(departmentId)).select('_id joiningDate').lean();
  const empIds = employees.map((e) => e._id);

  const [weekly, last] = await Promise.all([
    Timesheet.aggregate([
      { $match: { employeeId: { $in: empIds }, date: { $gte: firstMonday, $lte: lastSunday }, isDeleted: false } },
      {
        $group: {
          // Monday of the entry's week (dates are stored at UTC midnight)
          _id: { emp: '$employeeId', week: { $subtract: ['$date', { $multiply: [{ $subtract: [{ $isoDayOfWeek: '$date' }, 1] }, DAY] }] } },
          hours: { $sum: '$hours' },
          sent: { $sum: { $cond: [{ $in: ['$status', ['submitted', 'approved']] }, 1, 0] } },
          unsent: { $sum: { $cond: [{ $in: ['$status', ['draft', 'rejected']] }, 1, 0] } }
        }
      }
    ]),
    Timesheet.aggregate([
      { $match: { employeeId: { $in: empIds }, submittedAt: { $ne: null }, isDeleted: false } },
      { $group: { _id: '$employeeId', at: { $max: '$submittedAt' } } }
    ])
  ]);
  const byKey = new Map(weekly.map((w) => [`${w._id.emp}|${normalizeToUtcMidnight(w._id.week).getTime()}`, w]));

  const out = [];
  for (let i = 0; i < n; i++) {
    const monday = new Date(firstMonday.getTime() + i * 7 * DAY);
    const sunday = new Date(monday.getTime() + 7 * DAY - 1);
    // Nobody owes a week before they joined
    const staff = employees.filter((e) => !e.joiningDate || new Date(e.joiningDate) <= sunday);
    const capacityFor = await buildCapacityCalculator(monday, new Date(monday.getTime() + 4 * DAY));
    const expected = capacityFor ? await capacityFor(staff.map((e) => e._id)) : new Map();
    let missing = 0;
    for (const e of staff) {
      const t = byKey.get(`${e._id}|${monday.getTime()}`) || { hours: 0, sent: 0, unsent: 0 };
      if (weekCompliance(t, expected.get(String(e._id)) ?? 40).flagged) missing++;
    }
    out.push({
      weekStartDate: monday,
      weekNumber: getIsoWeekString(monday),
      totalEmployees: staff.length,
      compliant: staff.length - missing,
      missing,
      rate: staff.length ? Math.round(((staff.length - missing) / staff.length) * 10000) / 100 : 0
    });
  }

  return { weeks: out, lastSubmitted: Object.fromEntries(last.map((l) => [String(l._id), l.at])) };
};

export const remindMissingTimesheets = async ({ weekStartDate, employeeIds, user, ipAddress, userAgent }) => {
  const monday = getMondayOfWeek(weekStartDate);
  const weekLabel = getIsoWeekString(monday);

  const employees = await Employee.find({
    _id: { $in: employeeIds },
    isDeleted: false
  }).populate('userId');

  let remindedCount = 0;
  for (const emp of employees) {
    if (emp.userId) {
      await notify(emp.userId._id || emp.userId, {
        type: 'project',
        title: 'Timesheet Submission Reminder',
        body: `Please complete and submit your weekly timesheet for ${weekLabel}.`,
        link: '/timesheets/my'
      }).catch(() => {});
      remindedCount++;
    }
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'REMIND_TIMESHEETS',
    resource: 'Timesheet',
    resourceId: user._id,
    description: `Dispatched timesheet compliance reminders to ${remindedCount} employee(s) for ${weekLabel}`,
    ipAddress,
    userAgent
  });

  return {
    message: `Reminders successfully dispatched to ${remindedCount} employee(s)`,
    remindedCount
  };
};
