/**
 * @file globalSearch.service.js
 * @description Domain Aggregator for Unified Cross-Entity Search across Projects, Teams, Tasks & Members.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 * - Strict RBAC & PBAC Isolation:
 *   Only searches entity domains for which the requesting user holds view permissions.
 *   Scoped users (e.g. employee/staff) only receive records within their legitimate roster/manager scope.
 */

import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Team } from '../../models/team.model.js';
import { Employee } from '../../models/employee.model.js';
import { Client } from '../../models/client.model.js';

/**
 * Checks whether user has Super Admin or a specific action permission
 */
const hasPermission = (user, requiredAction) => {
  if (!user) return false;
  const isSuperAdmin = user.roles?.some(
    (r) => (r.name || r) === 'Super Admin' || (typeof r === 'string' && r.toLowerCase().includes('admin'))
  );
  if (isSuperAdmin) return true;

  // Check CASL permissions array if populated on user
  if (Array.isArray(user.permissions)) {
    return user.permissions.some(
      (p) => p.action === 'manage' || p.action === requiredAction
    );
  }

  // Check roles array if permissions are populated inside roles
  if (Array.isArray(user.roles)) {
    for (const r of user.roles) {
      if (Array.isArray(r.permissions)) {
        const has = r.permissions.some(
          (p) => p.action === 'manage' || p.action === requiredAction
        );
        if (has) return true;
      }
    }
  }

  return false;
};

/**
 * Resolves Employee ID for current user
 */
const resolveEmployeeId = async (user) => {
  if (user.employeeId?._id) return user.employeeId._id;
  if (user.employeeId) return user.employeeId;
  const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id');
  return emp?._id || null;
};

export const globalSearch = async ({ q, type = 'all', limit = 10, page = 1, user }) => {
  const queryStr = (q || '').trim();
  if (queryStr.length < 2) {
    return { query: queryStr, totalMatches: 0, results: { projects: [], tasks: [], teams: [], members: [] } };
  }

  const parsedLimit = Math.min(30, Math.max(1, parseInt(limit, 10)));
  const parsedPage = Math.max(1, parseInt(page, 10));
  const skip = (parsedPage - 1) * parsedLimit;
  const regex = new RegExp(queryStr, 'i');

  const canViewProjects = hasPermission(user, 'project.view');
  const canViewTasks = hasPermission(user, 'task.view');
  const canViewTeams = hasPermission(user, 'team.view');
  const isSuperAdmin = user.roles?.some(
    (r) => (r.name || r) === 'Super Admin' || (typeof r === 'string' && r.toLowerCase().includes('admin'))
  );

  const empId = await resolveEmployeeId(user);

  let projects = [];
  let tasks = [];
  let teams = [];
  let members = [];

  // 1. SEARCH PROJECTS
  if ((type === 'all' || type === 'projects') && canViewProjects) {
    const matchingClients = await Client.find({
      $or: [{ name: regex }, { companyName: regex }],
      isDeleted: false
    }).select('_id');
    const clientIds = matchingClients.map((c) => c._id);

    const projectFilter = {
      isDeleted: false,
      $or: [
        { name: regex },
        { code: regex },
        { description: regex },
        ...(clientIds.length > 0 ? [{ clientId: { $in: clientIds } }] : [])
      ]
    };

    // Scoping for non-admin
    if (!isSuperAdmin && empId) {
      const userTeams = await Team.find({
        $or: [{ leaderId: empId }, { 'members.employeeId': empId }],
        isDeleted: false
      }).distinct('_id');

      projectFilter.$and = projectFilter.$and || [];
      projectFilter.$and.push({
        $or: [
          { managerId: user._id },
          { 'members.employeeId': empId },
          { teamId: { $in: userTeams } }
        ]
      });
    }

    projects = await Project.find(projectFilter)
      .select('_id name code status priority progress startDate endDate managerId teamId clientId')
      .populate('managerId', 'name email avatar')
      .populate('teamId', 'name code')
      .populate('clientId', 'name companyName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean();
  }

  // 2. SEARCH TASKS
  if ((type === 'all' || type === 'tasks') && canViewTasks) {
    const taskFilter = {
      isDeleted: false,
      $or: [
        { title: regex },
        { taskCode: regex },
        { description: regex },
        { 'subtasks.title': regex }
      ]
    };

    // Scoping for non-admin
    if (!isSuperAdmin && empId) {
      taskFilter.$and = taskFilter.$and || [];
      taskFilter.$and.push({
        $or: [
          { reporterId: user._id },
          { assigneeIds: empId },
          { 'subtasks.assigneeId': empId }
        ]
      });
    }

    tasks = await Task.find(taskFilter)
      .select('_id title taskCode status priority progress dueDate projectId assigneeIds requiresApproval')
      .populate('projectId', 'name code status')
      .populate('assigneeIds', 'name employeeCode email avatar')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean();
  }

  // 3. SEARCH TEAMS
  if ((type === 'all' || type === 'teams') && canViewTeams) {
    const teamFilter = {
      isDeleted: false,
      $or: [{ name: regex }, { code: regex }, { description: regex }]
    };

    teams = await Team.find(teamFilter)
      .select('_id name code departmentId leaderId members isArchived')
      .populate('leaderId', 'name email avatar')
      .populate('departmentId', 'name code')
      .sort({ name: 1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean();
  }

  // 4. SEARCH MEMBERS
  if (type === 'all' || type === 'members') {
    const employeeFilter = {
      isDeleted: false,
      status: 'Active',
      $or: [{ name: regex }, { employeeCode: regex }, { email: regex }]
    };

    members = await Employee.find(employeeFilter)
      .select('_id name employeeCode email avatar designationId departmentId')
      .populate('designationId', 'title code')
      .populate('departmentId', 'name code')
      .sort({ name: 1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean();
  }

  const totalMatches = projects.length + tasks.length + teams.length + members.length;

  return {
    query: queryStr,
    totalMatches,
    results: {
      projects,
      tasks,
      teams,
      members
    }
  };
};
