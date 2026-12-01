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
  const client = await Client.findOne({ _id: id, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found');
  }

  if (updateData.companyName && updateData.companyName !== client.companyName) {
    const duplicate = await Client.findOne({
      _id: { $ne: id },
      companyName: new RegExp(`^${updateData.companyName.trim()}$`, 'i'),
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

export const createProject = async ({ projectData, user, scope = 'all', ipAddress, userAgent }) => {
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

  return await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: { path: 'leaderId', select: 'name employeeCode email' }
    })
    .populate('managerId', 'name email')
    .lean();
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

  // RBAC scope enforcement
  if (scope === 'own' || scope === 'team') {
    const employee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id');
    const empId = employee?._id;
    let teamIds = [];
    if (empId) {
      const userTeams = await Team.find({
        $or: [{ leaderId: empId }, { 'members.employeeId': empId }],
        isDeleted: false
      }).select('_id').lean();
      teamIds = userTeams.map((t) => t._id);
    }

    const orConditions = [{ managerId: user._id }];
    if (empId) {
      orConditions.push({ 'members.employeeId': empId });
    }
    if (teamIds.length > 0) {
      orConditions.push({ teamId: { $in: teamIds } });
    }
    filter.$or = orConditions;
  } else if (scope === 'department') {
    const employee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId');
    if (employee?.departmentId) {
      filter.departmentId = employee.departmentId;
    }
  }

  if (status) {
    filter.status = status;
  }
  if (departmentId) {
    filter.departmentId = departmentId;
  }
  if (clientId) {
    filter.clientId = clientId;
  }
  if (teamId) {
    filter.teamId = teamId;
  }
  if (priority) {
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

  if (search) {
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ]
    });
  }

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
        populate: { path: 'leaderId', select: 'name employeeCode email' }
      })
      .populate('managerId', 'name email')
      .populate('members.employeeId', 'name employeeCode email designationId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean(),
    Project.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.ceil(total / parsedLimit) || 1
    }
  };
};

export const getProjectById = async (id) => {
  const project = await Project.findOne({ _id: id, isDeleted: false })
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: { path: 'leaderId', select: 'name employeeCode email' }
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
  return project;
};

export const updateProject = async ({ id, updateData, user, scope = 'all', ipAddress, userAgent }) => {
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

  Object.assign(project, updateData);
  if (updateData.code) {
    project.code = updateData.code.toUpperCase();
  }
  await project.save();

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

  return await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: { path: 'leaderId', select: 'name employeeCode email' }
    })
    .populate('managerId', 'name email')
    .populate('members.employeeId', 'name employeeCode email')
    .lean();
};

export const assignProjectTeam = async ({ projectId, teamId, reason, user, ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');

  const previousTeamId = project.teamId;
  let team = null;

  if (teamId) {
    team = await Team.findOne({ _id: teamId, isDeleted: false }).populate('leaderId', 'name email userId');
    if (!team) throw new ApiError(404, 'Selected team does not exist or has been deleted');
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

  return await Project.findById(project._id)
    .populate('clientId', 'name companyName currency')
    .populate('departmentId', 'name')
    .populate({
      path: 'teamId',
      select: 'name code leaderId members',
      populate: { path: 'leaderId', select: 'name employeeCode email' }
    })
    .populate('managerId', 'name email')
    .populate('members.employeeId', 'name employeeCode email')
    .lean();
};

export const archiveProject = async ({ id, reason, user, ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');

  project.status = 'archived';
  await project.save();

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

export const restoreProject = async ({ id, reason, user, ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) throw new ApiError(404, 'Project not found');

  project.status = 'active';
  await project.save();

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

  let totalTasks = 0;
  let completedTasks = 0;

  if (Project.db.models.Task) {
    [totalTasks, completedTasks] = await Promise.all([
      Project.db.models.Task.countDocuments({ projectId: targetProjectId, isDeleted: false }),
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

export const deleteProject = async ({ id, user, ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  project.isDeleted = true;
  await project.save();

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

export const assignProjectMembers = async ({ projectId, members, user, ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  // Verify all employee IDs exist
  const employeeIds = members.map((m) => m.employeeId);
  const existingCount = await Employee.countDocuments({
    _id: { $in: employeeIds },
    isDeleted: false
  });

  if (existingCount !== employeeIds.length) {
    throw new ApiError(400, 'One or more assigned employees do not exist or have been archived');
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

  return await Project.findById(project._id)
    .populate('members.employeeId', 'name employeeId email designationId')
    .lean();
};

// =========================================================================
// ROW 22.3: TIMESHEET ENTRY & DAILY 24H CAP SERVICES
// =========================================================================

export const logTimeEntry = async ({ employeeId, projectId, taskId = null, date, hours, taskDescription, isBillable = true, user, ipAddress, userAgent }) => {
  const targetDate = normalizeToUtcMidnight(date);

  // Guard: Cannot log time more than 7 days in the future
  const now = new Date();
  const maxFutureDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7, 23, 59, 59, 999));
  if (targetDate > maxFutureDate) {
    throw new ApiError(400, 'Cannot log timesheets for dates more than 7 days in the future');
  }

  // 1. Verify project exists and is active
  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Selected project does not exist');
  }
  if (project.status === 'completed' || project.status === 'archived') {
    throw new ApiError(400, `Cannot log time to a ${project.status} project`);
  }
  if (taskId) {
    const linkedTask = await Task.findOne({ _id: taskId, projectId, isDeleted: false }).select('_id').lean();
    if (!linkedTask) {
      throw new ApiError(400, 'Selected task does not belong to the specified project');
    }
  }

  // 2. Invariant Check: Member Roster Isolation (Row 22.2)
  const isSuperAdmin = user?.roles?.includes('Super Admin');
  let isMember = project.members.some((m) => m.employeeId.toString() === employeeId.toString());

  if (!isMember && project.teamId) {
    const isTeamMember = await Team.exists({
      _id: project.teamId,
      $or: [
        { leaderId: employeeId },
        { 'members.employeeId': employeeId }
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

  // Exclude current project's existing entry if updating
  const otherProjectsHours = existingEntriesForDay
    .filter((entry) => entry.projectId.toString() !== projectId.toString())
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

  // 5. Upsert timesheet entry for (employeeId, projectId, targetDate)
  let timesheet = await Timesheet.findOne({
    employeeId,
    projectId,
    date: targetDate,
    isDeleted: false
  });

  if (timesheet) {
    if (timesheet.status === 'approved') {
      throw new ApiError(400, 'Approved timesheets are locked and cannot be modified');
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
    .populate('taskId', 'title code status')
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
  const isSuperAdmin = user?.roles?.includes('Super Admin') || user?.isSuperAdmin;
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id').lean();
  const isOwner = actorEmployee && timesheet.employeeId.toString() === actorEmployee._id.toString();
  if (!isOwner && !isSuperAdmin) {
    throw new ApiError(403, 'You are not authorized to modify another employee\'s timesheet entry');
  }

  // Invariant Check 3: Daily 24h cap on target date (handles date shift or hours update)
  const targetDate = updateData.date ? normalizeToUtcMidnight(updateData.date) : timesheet.date;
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

  return await Timesheet.findById(timesheet._id).populate('projectId', 'name code billingType').lean();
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

  // Invariant Check 2: Ownership validation (Anti-IDOR)
  const isSuperAdmin = user?.roles?.includes('Super Admin') || user?.isSuperAdmin;
  const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id').lean();
  const isOwner = actorEmployee && timesheet.employeeId.toString() === actorEmployee._id.toString();
  if (!isOwner && !isSuperAdmin) {
    throw new ApiError(403, 'You are not authorized to delete another employee\'s timesheet entry');
  }

  timesheet.isDeleted = true;
  await timesheet.save();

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

export const getPendingTimesheets = async ({ query = {}, user, scope = 'team' }) => {
  const { page = 1, limit = 20, departmentId, employeeId } = query;
  const filter = { status: 'submitted', isDeleted: false };

  if (scope === 'team') {
    // Subordinates reporting directly to user
    const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id');
    if (actorEmployee) {
      const subordinates = await Employee.find({ managerId: actorEmployee._id, isDeleted: false }).select('_id');
      filter.employeeId = { $in: subordinates.map((s) => s._id) };
    } else {
      filter.employeeId = { $in: [] };
    }
  } else if (scope === 'department') {
    const actorEmployee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId');
    if (actorEmployee?.departmentId) {
      const deptEmployees = await Employee.find({ departmentId: actorEmployee.departmentId, isDeleted: false }).select('_id');
      filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
    }
  }

  if (departmentId) {
    const deptEmployees = await Employee.find({ departmentId, isDeleted: false }).select('_id');
    filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
  }
  if (employeeId) {
    filter.employeeId = employeeId;
  }

  const skip = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
  const [data, total] = await Promise.all([
    Timesheet.find(filter)
      .populate('employeeId', 'name employeeId email designationId departmentId')
      .populate('projectId', 'name code billingType')
      .populate('taskId', 'title code status')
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
      isTeamMember = await Team.exists({
        leaderId: actorEmployee._id,
        'members.employeeId': targetEmployee._id,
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
    .populate('employeeId', 'name employeeId email')
    .populate('projectId', 'name code')
    .populate('taskId', 'title code status')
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
      const ledTeams = await Team.find({ leaderId: actorEmployee._id, isDeleted: false }).select('members.employeeId').lean();
      for (const t of ledTeams) {
        if (t.members) {
          t.members.forEach((m) => teamMemberEmpIds.add(m.employeeId.toString()));
        }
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
          approvedAt: null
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

  if (scope === 'own') {
    const employee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id');
    filter.employeeId = employee?._id;
  } else if (scope === 'department') {
    const employee = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId');
    if (employee?.departmentId) {
      const deptEmployees = await Employee.find({ departmentId: employee.departmentId, isDeleted: false }).select('_id');
      filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
    }
  }

  if (departmentId) {
    const deptEmployees = await Employee.find({ departmentId, isDeleted: false }).select('_id');
    filter.employeeId = { $in: deptEmployees.map((e) => e._id) };
  }

  const timesheets = await Timesheet.find(filter)
    .populate('employeeId', 'name employeeId departmentId')
    .populate('projectId', 'name code billingType')
    .lean();

  let totalBillableHours = 0;
  let totalNonBillableHours = 0;
  const employeeMap = new Map();

  for (const t of timesheets) {
    const empKey = t.employeeId?._id?.toString() || 'unknown';
    if (!employeeMap.has(empKey)) {
      employeeMap.set(empKey, {
        employeeId: t.employeeId?._id,
        name: t.employeeId?.name || 'Unknown',
        empCode: t.employeeId?.employeeId || '-',
        billableHours: 0,
        nonBillableHours: 0,
        totalHours: 0
      });
    }

    const empStats = employeeMap.get(empKey);
    if (t.isBillable) {
      totalBillableHours += t.hours;
      empStats.billableHours += t.hours;
    } else {
      totalNonBillableHours += t.hours;
      empStats.nonBillableHours += t.hours;
    }
    empStats.totalHours += t.hours;
  }

  const totalLoggedHours = totalBillableHours + totalNonBillableHours;
  const overallUtilizationRate = totalLoggedHours > 0 ? Math.round((totalBillableHours / totalLoggedHours) * 10000) / 100 : 0;

  const breakdown = Array.from(employeeMap.values()).map((emp) => ({
    ...emp,
    utilizationRate: emp.totalHours > 0 ? Math.round((emp.billableHours / emp.totalHours) * 10000) / 100 : 0
  }));

  return {
    summary: {
      totalBillableHours: Math.round(totalBillableHours * 100) / 100,
      totalNonBillableHours: Math.round(totalNonBillableHours * 100) / 100,
      totalLoggedHours: Math.round(totalLoggedHours * 100) / 100,
      overallUtilizationRate
    },
    breakdown
  };
};

// =========================================================================
// ROW 22.6: PROJECT PROFITABILITY & HOURLY COST SERVICES (Super Admin Only)
// =========================================================================

export const getProjectProfitabilityReport = async ({ user }) => {
  // Hard Invariant: Super Admin Access Guard
  const isSuperAdmin = user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin');
  if (!isSuperAdmin) {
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

  // Batch fetch all approved timesheets for all projects (eliminates N+1 queries)
  const projectIds = projects.map((p) => p._id);
  const allApprovedTimesheets = await Timesheet.find({
    projectId: { $in: projectIds },
    status: 'approved',
    isDeleted: false
  }).lean();

  // Batch fetch active salary structures for all distinct employees
  const uniqueEmployeeIds = [...new Set(allApprovedTimesheets.map((t) => t.employeeId.toString()))];
  const activeSalaries = await SalaryStructure.find({
    employeeId: { $in: uniqueEmployeeIds },
    status: 'active',
    isDeleted: false
  }).lean();

  const salaryMap = new Map();
  for (const s of activeSalaries) {
    salaryMap.set(s.employeeId.toString(), s);
  }

  const timesheetsByProject = new Map();
  for (const t of allApprovedTimesheets) {
    const pId = t.projectId.toString();
    if (!timesheetsByProject.has(pId)) {
      timesheetsByProject.set(pId, []);
    }
    timesheetsByProject.get(pId).push(t);
  }

  const report = [];

  for (const project of projects) {
    const timesheets = timesheetsByProject.get(project._id.toString()) || [];

    let totalLoggedHours = 0;
    let totalBillableHours = 0;
    let totalLaborCostPaisa = 0;
    let totalRevenuePaisa = 0;

    for (const entry of timesheets) {
      totalLoggedHours += entry.hours;
      if (entry.isBillable) {
        totalBillableHours += entry.hours;
      }

      // Check if project has a member custom rate or use project billing rate
      const memberConfig = project.members.find(
        (m) => m.employeeId.toString() === entry.employeeId.toString()
      );

      // Revenue Calculation
      if (entry.isBillable) {
        const billingRatePaisa = memberConfig?.customHourlyRatePaisa || project.hourlyBillingRatePaisa || 0;
        totalRevenuePaisa += Math.round(entry.hours * billingRatePaisa);
      }

      // Cost Calculation: Read from memory-mapped SalaryStructure
      // Standard Formula: basicSalary ÷ (22 workdays × 8 hours)
      const salary = salaryMap.get(entry.employeeId.toString());

      if (salary && salary.basicSalary) {
        const hourlyCostPaisa = Math.round(salary.basicSalary / (22 * 8));
        totalLaborCostPaisa += Math.round(entry.hours * hourlyCostPaisa);
      }
    }

    const grossProfitPaisa = totalRevenuePaisa - totalLaborCostPaisa;
    const profitMarginPercentage = totalRevenuePaisa > 0
      ? Math.round((grossProfitPaisa / totalRevenuePaisa) * 10000) / 100
      : 0;

    report.push({
      projectId: project._id,
      projectName: project.name,
      projectCode: project.code,
      client: project.clientId?.companyName || 'N/A',
      billingType: project.billingType,
      budgetPaisa: project.budgetPaisa || 0,
      totalLoggedHours: Math.round(totalLoggedHours * 100) / 100,
      totalBillableHours: Math.round(totalBillableHours * 100) / 100,
      totalRevenuePaisa,
      totalLaborCostPaisa,
      grossProfitPaisa,
      profitMarginPercentage,
      status: project.status
    });
  }

  return report;
};

// =========================================================================
// ROW 22.7: HR TIMESHEET COMPLIANCE SERVICES
// =========================================================================

export const getMissingTimesheets = async ({ weekStartDate, departmentId }) => {
  const monday = getMondayOfWeek(weekStartDate);
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000 + (23 * 60 + 59) * 60 * 1000 + 999);

  const empFilter = { isDeleted: false, status: { $in: ['Active', 'active', 'Probation'] } };
  if (departmentId) {
    empFilter.departmentId = departmentId;
  }

  const activeEmployees = await Employee.find(empFilter)
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .populate('managerId', 'name email')
    .lean();

  const missingList = [];

  for (const emp of activeEmployees) {
    const timesheets = await Timesheet.find({
      employeeId: emp._id,
      date: { $gte: monday, $lte: sunday },
      isDeleted: false
    }).lean();

    const totalHours = timesheets.reduce((acc, t) => acc + t.hours, 0);
    const hasSubmitted = timesheets.some((t) => t.status === 'submitted' || t.status === 'approved');

    // Missing if 0 hours or not submitted or total hours < 40
    if (totalHours === 0 || !hasSubmitted || totalHours < 40) {
      missingList.push({
        employeeId: emp._id,
        name: emp.name,
        empCode: emp.employeeCode || emp.employeeId || '-',
        department: emp.departmentId?.name || 'Unassigned',
        designation: emp.designationId?.title || 'Staff',
        manager: emp.managerId?.name || 'N/A',
        totalHoursLogged: Math.round(totalHours * 100) / 100,
        hasSubmitted,
        deficitHours: Math.max(0, 40 - totalHours)
      });
    }
  }

  return {
    weekStartDate: monday,
    weekNumber: getIsoWeekString(monday),
    totalMissingCount: missingList.length,
    missingList
  };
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
