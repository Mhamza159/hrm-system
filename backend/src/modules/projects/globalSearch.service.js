/**
 * @file globalSearch.service.js
 * @description One search box across projects, tasks, teams and people.
 *
 * Each section is answered by the same list function its own page uses, with the scope of the
 * matching view permission, so search can never show what the list would not: projects
 * (project.view), tasks (task.view), teams (team.view), people (employee.view: the whole
 * directory, your department, or nobody). The text is matched literally, never as a pattern.
 */

import { Employee } from '../../models/employee.model.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { buildAbilityForUser, getEffectiveScopeForAction } from '../../middlewares/checkPermission.js';
import { getProjects } from './project.service.js';
import { getTasks } from './task.service.js';
import { getTeams } from './team.service.js';

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The scope held for an action, or null when the user holds no such grant */
const scopeFor = (user, action) => {
  if (isUserSuperAdmin(user)) return 'all';
  let holds = false;
  try {
    holds = buildAbilityForUser(user).can(action, 'all');
  } catch {
    holds = false;
  }
  return holds ? getEffectiveScopeForAction(user, action) : null;
};

export const globalSearch = async ({ q, type = 'all', limit = 10, page = 1, user }) => {
  const queryStr = String(q || '').trim().slice(0, 100);
  const empty = { query: queryStr, totalMatches: 0, results: { projects: [], tasks: [], teams: [], members: [] } };
  if (queryStr.length < 2) return empty;

  const parsedLimit = Math.min(30, Math.max(1, parseInt(limit, 10) || 10));
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const wants = (t) => type === 'all' || type === t;
  const listQuery = { search: queryStr, limit: parsedLimit, page: parsedPage };

  const projectScope = scopeFor(user, 'project.view');
  const taskScope = scopeFor(user, 'task.view');
  const teamScope = scopeFor(user, 'team.view');
  const peopleScope = scopeFor(user, 'employee.view');

  const [projects, tasks, teams, members] = await Promise.all([
    wants('projects') && projectScope ? getProjects({ query: listQuery, user, scope: projectScope }).then((r) => r.data) : [],
    wants('tasks') && taskScope ? getTasks({ query: listQuery, user, scope: taskScope }).then((r) => r.data) : [],
    wants('teams') && teamScope ? getTeams({ query: listQuery, user, scope: teamScope }).then((r) => r.teams) : [],
    (async () => {
      if (!wants('members') || !peopleScope || peopleScope === 'own') return [];
      const regex = new RegExp(escapeRegex(queryStr), 'i');
      const filter = { isDeleted: false, status: { $nin: ['Resigned', 'Terminated'] }, $or: [{ name: regex }, { employeeCode: regex }, { email: regex }] };
      if (peopleScope !== 'all') {
        const me = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
        if (!me?.departmentId) return [];
        filter.departmentId = me.departmentId;
      }
      return Employee.find(filter)
        .select('_id name employeeCode email avatar designationId departmentId')
        .populate('designationId', 'title code')
        .populate('departmentId', 'name code')
        .sort({ name: 1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit)
        .lean();
    })()
  ]);

  return {
    query: queryStr,
    totalMatches: projects.length + tasks.length + teams.length + members.length,
    results: { projects, tasks, teams, members }
  };
};
