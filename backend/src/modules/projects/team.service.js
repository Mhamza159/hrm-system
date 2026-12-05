/**
 * @file team.service.js
 * @description Domain Business Logic for Functional Team Management.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Service Layer (Business Logic & Database Mutations)
 * - Invariants:
 *   1. Single Team Leader per team (must be an active eligible employee).
 *   2. Removing an employee from a team NEVER deletes their project or task assignments.
 *   3. Permanent deletion is strictly blocked; only soft-archive & restore is permitted.
 *   4. Every state mutation writes to AuditLog and dispatches notifications.
 */

import mongoose from 'mongoose';
import { Team } from '../../models/team.model.js';
import { Employee } from '../../models/employee.model.js';
import { Department } from '../../models/department.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { User } from '../../models/user.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Resolves user employee reference safely (sync).
 */
const resolveEmployeeId = (user) => {
  return user?.employeeId?._id || user?.employeeId || null;
};

/**
 * Resolves user employee reference asynchronously with fallback to User.userId query.
 */
const resolveEmployeeIdAsync = async (user) => {
  const direct = resolveEmployeeId(user);
  if (direct) return direct;
  if (user?._id) {
    const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id departmentId').lean();
    return emp?._id || null;
  }
  return null;
};

/**
 * Resolves user department reference safely.
 */
const resolveDepartmentId = async (user) => {
  const direct = user?.employeeId?.departmentId?._id || user?.employeeId?.departmentId || user?.departmentId;
  if (direct) return direct;
  // authenticate() leaves employeeId unpopulated, so read the department from the profile
  const empId = resolveEmployeeId(user);
  if (!empId) return null;
  const emp = await Employee.findById(empId).select('departmentId').lean();
  return emp?.departmentId || null;
};

/**
 * 403 unless the team is inside the user's scope.
 * view: a department grant sees its department's teams plus teams it leads or belongs to;
 * own/team grants see teams they lead or actively belong to.
 * write: a department grant changes only its department's teams; own/team only teams they lead.
 */
export const assertTeamInScope = async (team, user, scope = 'all', { write = false } = {}) => {
  if (!scope || scope === 'all' || isUserSuperAdmin(user)) return;
  const empId = await resolveEmployeeIdAsync(user);
  const deptId = await resolveDepartmentId(user);
  const leaderId = team.leaderId?._id || team.leaderId;
  const isLeader = empId && String(leaderId) === String(empId);
  const isMember = empId && (team.members || []).some((m) => String(m.employeeId?._id || m.employeeId) === String(empId) && m.status !== 'inactive');
  const inDept = deptId && String(team.departmentId?._id || team.departmentId) === String(deptId);

  const ok = scope === 'department'
    ? (write ? inDept : inDept || isLeader || isMember)
    : (write ? isLeader : isLeader || isMember);
  if (!ok) {
    throw new ApiError(403, write
      ? 'You can only change teams within your own department'
      : 'You can only view teams in your department or that you belong to');
  }
};

/** Under a department grant, the person must belong to the team's department */
const assertSameDepartment = async (employeeDoc, team, scope) => {
  if (scope !== 'department') return;
  if (String(employeeDoc.departmentId) !== String(team.departmentId?._id || team.departmentId)) {
    throw new ApiError(403, 'Forbidden: Cannot assign cross-department employees under department scope.');
  }
};

// =========================================================================
// 1. TEAM CREATION
// =========================================================================

export const createTeam = async ({ teamData, user, scope = 'all', ipAddress, userAgent }) => {
  const code = teamData.code.trim().toUpperCase();
  const name = teamData.name.trim();

  // 0. PBAC Department Scope Guard for Department Managers
  if (scope === 'department') {
    const actorDeptId = await resolveDepartmentId(user);
    if (!actorDeptId || actorDeptId.toString() !== teamData.departmentId?.toString()) {
      throw new ApiError(403, 'Forbidden: You can only charter teams within your own department.');
    }
  }

  // 1. Check duplicate code or name
  const existing = await Team.findOne({
    $or: [{ code }, { name: new RegExp(`^${name}$`, 'i') }],
    isDeleted: false
  });
  if (existing) {
    if (existing.code === code) {
      throw new ApiError(409, `A team with code "${code}" already exists.`);
    }
    throw new ApiError(409, `A team with name "${name}" already exists.`);
  }

  // 2. Validate department existence
  const dept = await Department.findOne({ _id: teamData.departmentId, isDeleted: false });
  if (!dept) {
    throw new ApiError(404, 'Specified department not found or is archived.');
  }

  // 3. Validate leader existence & active status
  const leader = await Employee.findOne({ _id: teamData.leaderId, isDeleted: false, status: 'Active' });
  if (!leader) {
    throw new ApiError(400, 'Selected Team Leader must be an active, valid employee.');
  }
  if (scope === 'department' && leader.departmentId?.toString() !== teamData.departmentId?.toString()) {
    throw new ApiError(403, 'Forbidden: Team Leader must belong to your department.');
  }

  // 4. Assemble members array with de-duplication
  const memberSet = new Set();
  const members = [];
  const membershipHistory = [];

  // Leader is always included in members roster
  memberSet.add(leader._id.toString());
  members.push({
    employeeId: leader._id,
    role: 'Lead',
    joinedAt: new Date(),
    status: 'active',
    addedBy: user._id
  });
  membershipHistory.push({
    employeeId: leader._id,
    action: 'added',
    changedBy: user._id,
    date: new Date(),
    reason: 'Designated as Team Leader'
  });

  if (Array.isArray(teamData.members) && teamData.members.length > 0) {
    const requestedMemberIds = teamData.members.map((m) => m.employeeId).filter(Boolean);
    const validEmployees = await Employee.find({
      _id: { $in: requestedMemberIds },
      isDeleted: false,
      status: 'Active'
    }).select('_id departmentId').lean();
    const validEmpMap = new Map(validEmployees.map((e) => [e._id.toString(), e]));

    for (const m of teamData.members) {
      const empIdStr = m.employeeId?.toString();
      if (!empIdStr || memberSet.has(empIdStr)) continue;
      const empDoc = validEmpMap.get(empIdStr);
      if (!empDoc) {
        throw new ApiError(400, `Employee ${empIdStr} is inactive or does not exist.`);
      }
      if (scope === 'department' && empDoc.departmentId?.toString() !== teamData.departmentId?.toString()) {
        throw new ApiError(403, 'Forbidden: Cannot assign cross-department employees under department scope.');
      }
      memberSet.add(empIdStr);
      members.push({
        employeeId: m.employeeId,
        role: m.role || 'Member',
        joinedAt: new Date(),
        status: 'active',
        addedBy: user._id
      });
      membershipHistory.push({
        employeeId: m.employeeId,
        action: 'added',
        changedBy: user._id,
        date: new Date(),
        reason: 'Initial team assignment'
      });
    }
  }

  // 5. Create team document
  const team = await Team.create({
    name,
    code,
    description: teamData.description || '',
    departmentId: teamData.departmentId,
    leaderId: leader._id,
    members,
    membershipHistory,
    status: 'active',
    isDeleted: false
  });

  // 6. Record immutable audit log
  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Team',
    resourceId: team._id,
    after: team.toObject(),
    ipAddress,
    userAgent
  });

  // 7. Dispatch notifications & real-time socket events
  const recipientEmployees = await Employee.find({ _id: { $in: Array.from(memberSet) } }).select('userId');
  const recipientUserIds = recipientEmployees.map((e) => e.userId).filter(Boolean);

  if (recipientUserIds.length > 0) {
    notify(recipientUserIds, {
      title: 'New Team Assignment',
      message: `You have been assigned to team "${team.name}" (${team.code}).`,
      module: 'projects',
      link: `/projects/teams/${team._id}`,
      priority: 'medium'
    });
  }

  broadcastCacheInvalidation(['Team', 'Project'], { company: true });

  return Team.findById(team._id)
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar')
    .populate('members.employeeId', 'name employeeCode email avatar');
};

// =========================================================================
// 2. RETRIEVE TEAMS (SCOPED)
// =========================================================================

export const getTeams = async ({ query = {}, user, scope = 'all' }) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false };

  // Status filter (defaults to 'active')
  if (query.status && ['active', 'archived'].includes(query.status)) {
    filter.status = query.status;
  } else if (!query.status) {
    filter.status = 'active';
  }

  // Search filter
  if (typeof query.search === 'string' && query.search.trim()) {
    const s = escapeRegex(query.search.trim());
    // Also find employees matching name or code to search by leader/member
    const matchingEmployees = await Employee.find({
      $or: [
        { name: new RegExp(s, 'i') },
        { employeeCode: new RegExp(s, 'i') }
      ],
      isDeleted: false
    }).select('_id').lean();
    const matchingEmpIds = matchingEmployees.map((e) => e._id);

    filter.$or = [
      { name: new RegExp(s, 'i') },
      { code: new RegExp(s, 'i') },
      { description: new RegExp(s, 'i') },
      ...(matchingEmpIds.length > 0 ? [
        { leaderId: { $in: matchingEmpIds } },
        { 'members.employeeId': { $in: matchingEmpIds } }
      ] : [])
    ];
  }

  // Department filter
  if (query.departmentId && mongoose.isValidObjectId(query.departmentId)) {
    filter.departmentId = query.departmentId;
  }

  // CASL Data Scope Filtering
  const userEmpId = resolveEmployeeId(user);
  const userDeptId = await resolveDepartmentId(user);

  if (scope === 'own') {
    if (!userEmpId) {
      return { teams: [], meta: { page, limit, total: 0, totalPages: 0 } };
    }
    filter.$and = [
      filter.$and || {},
      {
        $or: [
          { leaderId: userEmpId },
          { 'members.employeeId': userEmpId, 'members.status': 'active' }
        ]
      }
    ];
  } else if (scope === 'team') {
    if (!userEmpId) {
      return { teams: [], meta: { page, limit, total: 0, totalPages: 0 } };
    }
    filter.$and = [
      filter.$and || {},
      {
        $or: [
          { leaderId: userEmpId },
          { 'members.employeeId': userEmpId, 'members.status': 'active' },
          ...(userDeptId ? [{ departmentId: userDeptId }] : [])
        ]
      }
    ];
  } else if (scope === 'department') {
    if (!userDeptId && !userEmpId) {
      return { teams: [], meta: { page, limit, total: 0, totalPages: 0 } };
    }
    // own department, plus teams the manager leads or belongs to in other departments
    filter.$and = [
      filter.$and || {},
      {
        $or: [
          ...(userDeptId ? [{ departmentId: userDeptId }] : []),
          ...(userEmpId ? [{ leaderId: userEmpId }, { members: { $elemMatch: { employeeId: userEmpId, status: 'active' } } }] : [])
        ]
      }
    ];
  }

  const [total, teams] = await Promise.all([
    Team.countDocuments(filter),
    Team.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('departmentId', 'name code')
      .populate('leaderId', 'name employeeCode email avatar')
      .populate('members.employeeId', 'name employeeCode email avatar')
      .lean()
  ]);

  // Enrich with accurate live project counts
  const teamIds = teams.map((t) => t._id);
  const projectCounts = teamIds.length > 0
    ? await Project.aggregate([
        { $match: { teamId: { $in: teamIds }, isDeleted: false } },
        {
          $group: {
            _id: '$teamId',
            totalProjects: { $sum: 1 },
            activeProjects: {
              $sum: { $cond: [{ $in: ['$status', ['active', 'in_progress']] }, 1, 0] }
            }
          }
        }
      ])
    : [];

  const projectCountMap = new Map(projectCounts.map((p) => [p._id.toString(), p]));
  teams.forEach((t) => {
    const p = projectCountMap.get(t._id.toString());
    t.assignedProjectsCount = p?.totalProjects || 0;
    t.activeProjectsCount = p?.activeProjects || 0;
  });

  const totalPages = Math.ceil(total / limit) || 1;

  return {
    teams,
    meta: {
      page,
      limit,
      total,
      totalPages
    }
  };
};

// =========================================================================
// 3. RETRIEVE SINGLE TEAM BY ID
// =========================================================================

export const getTeamById = async ({ id, user, scope = 'all' }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid team ID format');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false })
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar')
    .populate(memberProfilePopulate('members.employeeId'))
    .populate('membershipHistory.employeeId', 'name employeeCode email avatar')
    .populate('membershipHistory.changedBy', 'name email')
    .populate('archivedBy', 'name email');

  if (!team) {
    throw new ApiError(404, 'Team not found or has been deleted');
  }
  await assertTeamInScope(team, user, scope);

  // Count active projects associated with team members
  const memberEmployeeIds = team.members.filter((m) => m.status === 'active').map((m) => m.employeeId?._id || m.employeeId);
  const activeProjectsCount = await Project.countDocuments({
    'members.employeeId': { $in: memberEmployeeIds },
    status: { $ne: 'archived' },
    isDeleted: false
  });

  const teamObj = team.toObject();
  teamObj.activeProjectsCount = activeProjectsCount;

  return teamObj;
};

// =========================================================================
// 4. UPDATE TEAM CHARTER
// =========================================================================

export const updateTeam = async ({ id, updateData, user, scope = 'all', ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid team ID');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  await assertTeamInScope(team, user, scope, { write: true });

  const before = team.toObject();

  if (updateData.name && updateData.name.trim() !== team.name) {
    const duplicate = await Team.findOne({
      _id: { $ne: id },
      name: new RegExp('^' + escapeRegex(updateData.name.trim()) + '$', 'i'),
      isDeleted: false
    });
    if (duplicate) {
      throw new ApiError(409, `Another team with name "${updateData.name.trim()}" already exists`);
    }
    team.name = updateData.name.trim();
  }

  if (typeof updateData.description === 'string') {
    team.description = updateData.description.trim();
  }

  // Update Team Leader if requested
  if (updateData.leaderId && updateData.leaderId !== team.leaderId.toString()) {
    const newLeader = await Employee.findOne({ _id: updateData.leaderId, isDeleted: false, status: 'Active' });
    if (!newLeader) {
      throw new ApiError(400, 'Selected new Team Leader is invalid or inactive');
    }
    await assertSameDepartment(newLeader, team, scope);

    const previousLeaderId = team.leaderId;
    team.leaderId = newLeader._id;

    // Ensure new leader is in members roster
    const existingMember = team.members.find((m) => m.employeeId.toString() === newLeader._id.toString());
    if (existingMember) {
      existingMember.role = 'Lead';
      existingMember.status = 'active';
    } else {
      team.members.push({
        employeeId: newLeader._id,
        role: 'Lead',
        joinedAt: new Date(),
        status: 'active',
        addedBy: user._id
      });
    }

    team.membershipHistory.push({
      employeeId: newLeader._id,
      action: 'role_changed',
      changedBy: user._id,
      date: new Date(),
      reason: `Promoted to Team Leader (replacing previous leader)`
    });

    // Notify new leader
    if (newLeader.userId) {
      notify([newLeader.userId], {
        title: 'Appointed as Team Leader',
        message: `You have been appointed as Leader for team "${team.name}".`,
        module: 'projects',
        link: `/projects/teams/${team._id}`,
        priority: 'high'
      });
    }
  }

  await team.save();

  // Human-readable entry for Activity Trail (the raw Team snapshots showed ObjectId buffers)
  const changed = [
    before.name !== team.name && `name to "${team.name}"`,
    (before.description || '') !== (team.description || '') && 'description',
    String(before.leaderId) !== String(team.leaderId) && 'team leader',
    String(before.departmentId) !== String(team.departmentId) && 'department'
  ].filter(Boolean);
  await recordAuditLog({
    actorId: user._id,
    actor: user,
    action: 'UPDATE',
    resource: 'Team',
    resourceId: team._id,
    description: changed.length ? `Updated ${changed.join(', ')}` : 'Updated team details',
    details: { changed: changed.join(', ') || 'details' },
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation(['Team', 'Project'], { company: true });

  return Team.findById(team._id)
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar')
    .populate('members.employeeId', 'name employeeCode email avatar');
};

// =========================================================================
// 5. MANAGE TEAM MEMBERSHIP (ADD, REMOVE, ROLE CHANGE)
// =========================================================================

export const manageTeamMembership = async ({ id, action, employeeId, role = 'Member', reason = '', user, scope = 'all', ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(employeeId)) {
    throw new ApiError(400, 'Invalid team or employee ID');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }

  await assertTeamInScope(team, user, scope, { write: true });
  if (team.status === 'archived') {
    throw new ApiError(400, 'Cannot modify membership of an archived team. Restore team first.');
  }

  const employee = await Employee.findOne({ _id: employeeId, isDeleted: false });
  if (!employee) {
    throw new ApiError(404, 'Employee record not found');
  }

  const empIdStr = employeeId.toString();

  if (action === 'add') {
    if (['Resigned', 'Terminated', 'Suspended'].includes(employee.status)) {
      throw new ApiError(400, `${employee.name} no longer works here and cannot join a team`);
    }
    await assertSameDepartment(employee, team, scope);
    const existing = team.members.find((m) => m.employeeId.toString() === empIdStr);
    if (existing && existing.status === 'active') {
      throw new ApiError(400, `Employee "${employee.name}" is already an active member of this team`);
    }

    if (existing && existing.status === 'inactive') {
      existing.status = 'active';
      existing.role = role || existing.role;
      existing.joinedAt = new Date();
    } else {
      team.members.push({
        employeeId,
        role: role || 'Member',
        joinedAt: new Date(),
        status: 'active',
        addedBy: user._id
      });
    }

    team.membershipHistory.push({
      employeeId,
      action: 'added',
      newRole: role || 'Member',
      changedBy: user._id,
      date: new Date(),
      reason: reason || 'Added to team roster'
    });

    if (employee.userId) {
      notify([employee.userId], {
        title: 'Team Membership Added',
        message: `You were added to team "${team.name}".`,
        module: 'projects',
        link: `/projects/teams/${team._id}`,
        priority: 'medium'
      });
    }
  } else if (action === 'remove') {
    if (team.leaderId.toString() === empIdStr) {
      throw new ApiError(400, 'Cannot remove the Team Leader. Please reassign the Leader before removing this member.');
    }

    const member = team.members.find((m) => m.employeeId.toString() === empIdStr && m.status === 'active');
    if (!member) {
      throw new ApiError(404, 'Employee is not an active member of this team');
    }

    const prevRole = member.role;
    member.status = 'inactive';

    team.membershipHistory.push({
      employeeId,
      action: 'removed',
      previousRole: prevRole,
      changedBy: user._id,
      date: new Date(),
      reason: reason || 'Removed from team roster'
    });

    if (employee.userId) {
      notify([employee.userId], {
        title: 'Team Membership Updated',
        message: `You were removed from team "${team.name}".`,
        module: 'projects',
        priority: 'medium'
      });
    }
  } else if (action === 'role_changed') {
    const member = team.members.find((m) => m.employeeId.toString() === empIdStr && m.status === 'active');
    if (!member) {
      throw new ApiError(404, 'Employee is not an active member of this team');
    }

    const prevRole = member.role;
    member.role = role;

    team.membershipHistory.push({
      employeeId,
      action: 'role_changed',
      previousRole: prevRole,
      newRole: role,
      changedBy: user._id,
      date: new Date(),
      reason: reason || `Role adjusted from ${prevRole} to ${role}`
    });

    if (employee.userId) {
      notify([employee.userId], {
        title: 'Team Role Updated',
        message: `Your role in team "${team.name}" was updated to ${role}.`,
        module: 'projects',
        link: `/projects/teams/${team._id}`,
        priority: 'medium'
      });
    }
  }

  await team.save();

  const last = team.membershipHistory[team.membershipHistory.length - 1] || {};
  const who = employee.name || 'Employee';
  const description =
    action === 'add'
      ? `Added ${who} to the team as ${last.newRole || role || 'Member'}`
      : action === 'remove'
      ? `Removed ${who} from the team`
      : `Changed ${who}'s role from ${last.previousRole || '—'} to ${last.newRole || role}`;
  await recordAuditLog({
    actorId: user._id,
    actor: user,
    action: 'UPDATE',
    resource: 'Team',
    resourceId: team._id,
    description,
    details: {
      employee: who,
      previousRole: last.previousRole || undefined,
      newRole: last.newRole || undefined,
      reason: last.reason || reason || undefined
    },
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation(['Team', 'Project'], { company: true });

  return Team.findById(team._id)
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar')
    .populate('members.employeeId', 'name employeeCode email avatar')
    .populate('membershipHistory.employeeId', 'name employeeCode email avatar')
    .populate('membershipHistory.changedBy', 'name email');
};

// =========================================================================
// 6. ARCHIVE & RESTORE LIFECYCLE
// =========================================================================

export const archiveTeam = async ({ id, reason = '', user, scope = 'all', ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid team ID');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  await assertTeamInScope(team, user, scope, { write: true });

  if (team.status === 'archived') {
    throw new ApiError(400, 'Team is already archived');
  }

  const before = team.toObject();

  team.status = 'archived';
  team.archivedAt = new Date();
  team.archivedBy = user._id;
  team.archiveReason = reason.trim();

  await team.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'ARCHIVE',
    resource: 'Team',
    resourceId: team._id,
    before,
    after: team.toObject(),
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation(['Team', 'Project'], { company: true });

  return team;
};

export const restoreTeam = async ({ id, user, scope = 'all', ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid team ID');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false });
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  await assertTeamInScope(team, user, scope, { write: true });

  if (team.status === 'active') {
    throw new ApiError(400, 'Team is already active');
  }

  const before = team.toObject();

  team.status = 'active';
  team.archivedAt = null;
  team.archivedBy = null;
  team.archiveReason = '';

  await team.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'RESTORE',
    resource: 'Team',
    resourceId: team._id,
    before,
    after: team.toObject(),
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation(['Team', 'Project'], { company: true });

  return team;
};

// =========================================================================
// 7. TEAM DASHBOARD & WORKLOAD TELEMETRY
// =========================================================================

// Roster cards need the member's designation, department and assigned shift (not just ids)
const memberProfilePopulate = (path, extraFields = '') => ({
  path,
  select: `name employeeCode email avatar status designationId departmentId shiftId ${extraFields}`.trim(),
  populate: [
    { path: 'designationId', select: 'title grade' },
    { path: 'departmentId', select: 'name code' },
    { path: 'shiftId', select: 'name startTime endTime' }
  ]
});

export const getTeamDashboard = async ({ id, user, scope = 'all' }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid team ID');
  }

  const team = await Team.findOne({ _id: id, isDeleted: false })
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar designationId')
    .populate(memberProfilePopulate('members.employeeId', 'phone'))
    .populate({
      path: 'membershipHistory.employeeId',
      select: 'name employeeCode avatar designationId',
      populate: { path: 'designationId', select: 'title' }
    })
    .populate('membershipHistory.changedBy', 'name email');

  if (!team) {
    throw new ApiError(404, 'Team not found');
  }
  await assertTeamInScope(team, user, scope);

  const activeMembers = team.members.filter((m) => m.status === 'active');
  const activeMemberIds = activeMembers.map((m) => m.employeeId?._id || m.employeeId);

  // Query projects assigned directly to this team (or where active members participate)
  const assignedProjects = await Project.find({
    $or: [
      { teamId: team._id },
      { 'members.employeeId': { $in: activeMemberIds } }
    ],
    isDeleted: false
  })
    .select('name code status priority billingType startDate endDate progress managerId')
    .populate('managerId', 'name employeeCode avatar')
    .lean();

  const activeProjects = assignedProjects.filter((p) => ['active', 'in_progress'].includes(p.status));
  const projectIds = assignedProjects.map((p) => p._id);

  // Aggregate Task telemetry for these projects
  const tasks = projectIds.length > 0
    ? await Task.find({
        projectId: { $in: projectIds },
        isDeleted: false
      }).select('status priority dueDate progress').lean()
    : [];

  const now = new Date();
  const taskStats = {
    total: tasks.length,
    todo: tasks.filter((t) => t.status === 'todo').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    inReview: tasks.filter((t) => t.status === 'in_review').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    overdue: tasks.filter((t) => t.status !== 'completed' && t.dueDate && new Date(t.dueDate) < now).length,
    completionRate: tasks.length > 0
      ? Math.round((tasks.filter((t) => t.status === 'completed').length / tasks.length) * 100)
      : 0
  };

  return {
    team: {
      _id: team._id,
      name: team.name,
      code: team.code,
      description: team.description,
      status: team.status,
      createdAt: team.createdAt,
      archivedAt: team.archivedAt,
      archiveReason: team.archiveReason,
      department: team.departmentId,
      leader: team.leaderId,
      memberCount: activeMembers.length,
      members: activeMembers,
      recentHistory: team.membershipHistory.slice().reverse()
    },
    metrics: {
      totalMembers: activeMembers.length,
      assignedProjectsCount: assignedProjects.length,
      activeProjectsCount: activeProjects.length,
      taskStats
    },
    projects: assignedProjects
  };
};

// =========================================================================
// 8. USER DASHBOARD ASSOCIATED SQUADS (MY TEAMS)
// =========================================================================

export const getMyTeams = async ({ user }) => {
  const userEmpId = resolveEmployeeId(user);
  if (!userEmpId) {
    return { ledTeams: [], memberTeams: [], allTeams: [] };
  }

  const teams = await Team.find({
    isDeleted: false,
    status: 'active',
    $or: [
      { leaderId: userEmpId },
      { 'members.employeeId': userEmpId, 'members.status': 'active' }
    ]
  })
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar')
    .populate('members.employeeId', 'name employeeCode email avatar')
    .lean();

  const teamIds = teams.map((t) => t._id);
  const projectCounts = teamIds.length > 0
    ? await Project.aggregate([
        { $match: { teamId: { $in: teamIds }, isDeleted: false } },
        {
          $group: {
            _id: '$teamId',
            total: { $sum: 1 },
            active: { $sum: { $cond: [{ $in: ['$status', ['active', 'in_progress']] }, 1, 0] } }
          }
        }
      ])
    : [];

  const pMap = new Map(projectCounts.map((p) => [p._id.toString(), p]));

  const enrichedTeams = teams.map((t) => {
    const isLeader = t.leaderId?._id?.toString() === userEmpId.toString();
    const myMemberDoc = t.members?.find((m) => m.employeeId?._id?.toString() === userEmpId.toString() && m.status === 'active');
    const myRole = isLeader ? 'Lead' : (myMemberDoc?.role || 'Member');
    const p = pMap.get(t._id.toString());
    return {
      ...t,
      isLeader,
      myRole,
      assignedProjectsCount: p?.total || 0,
      activeProjectsCount: p?.active || 0,
      activeMembersCount: t.members?.filter((m) => m.status === 'active').length || 0
    };
  });

  return {
    ledTeams: enrichedTeams.filter((t) => t.isLeader),
    memberTeams: enrichedTeams.filter((t) => !t.isLeader),
    allTeams: enrichedTeams
  };
};

// =========================================================================
// 9. MY TEAM TASKS (PBAC-SCOPED TEAM TASKS)
// =========================================================================

export const getMyTeamTasks = async ({ teamId, user, scope = 'own' }) => {
  const userEmpId = await resolveEmployeeIdAsync(user);
  const team = await Team.findOne({ _id: teamId, isDeleted: false }).lean();
  if (!team) {
    throw new ApiError(404, 'Team not found.');
  }

  const isLeader = team.leaderId?.toString() === userEmpId?.toString();
  const isMember = team.members?.some(
    (m) => m.employeeId?.toString() === userEmpId?.toString() && m.status === 'active'
  );

  // Company-wide or department team viewers see the whole squad's work, inside their scope
  const isAdmin = isUserSuperAdmin(user);
  const broadViewer = isAdmin || ((scope === 'all' || scope === 'department') &&
    (await assertTeamInScope(team, user, scope).then(() => true, () => false)));

  if (!isLeader && !isMember && !broadViewer) {
    throw new ApiError(403, 'Forbidden: You are not assigned to this squad.');
  }

  // Find all projects belonging to this team
  const projects = await Project.find({ teamId: team._id, isDeleted: false })
    .select('_id name code status')
    .lean();
  const projectIds = projects.map((p) => p._id);

  if (projectIds.length === 0) {
    return { tasks: [], canViewAllTeamTasks: false };
  }

  // Build task query
  const taskQuery = {
    projectId: { $in: projectIds },
    isDeleted: false
  };

  // If regular member without team.manage or elevated task scope, only return own tasks
  const canViewAllTeamTasks = broadViewer || isLeader;

  if (!canViewAllTeamTasks) {
    taskQuery.$or = [{ assigneeIds: userEmpId }, { assigneeId: userEmpId }];
  }

  const tasks = await Task.find(taskQuery)
    .populate('assigneeIds', 'name employeeCode email avatar')
    .populate('reporterId', 'name email avatar')
    .populate('projectId', 'name code teamId')
    .sort({ dueDate: 1, priority: -1 })
    .lean();

  return { tasks, canViewAllTeamTasks };
};

// =========================================================================
// 10. UNIFIED MY TEAM OVERVIEW (SQUADS + DIRECT REPORTS)
// =========================================================================

export const getMyTeamOverview = async ({ user }) => {
  const userEmpId = await resolveEmployeeIdAsync(user);
  if (!userEmpId) {
    return {
      employee: null,
      squads: [],
      directReports: [],
      isLineManager: false,
      stats: { totalSquads: 0, ledSquadsCount: 0, memberSquadsCount: 0, totalDirectReports: 0 }
    };
  }

  // 1. Employee profile summary
  const currentEmployee = await Employee.findById(userEmpId)
    .populate('departmentId', 'name code')
    .populate('designationId', 'title grade')
    .select('name employeeCode email avatar departmentId designationId')
    .lean();

  // 2. Fetch functional delivery squads
  const squads = await Team.find({
    isDeleted: false,
    status: 'active',
    $or: [
      { leaderId: userEmpId },
      { 'members.employeeId': userEmpId, 'members.status': 'active' }
    ]
  })
    .populate('departmentId', 'name code')
    .populate('leaderId', 'name employeeCode email avatar designationId')
    .populate(memberProfilePopulate('members.employeeId'))
    .lean();

  const squadIds = squads.map((s) => s._id);

  // 3. Projects assigned to these squads
  const projects = squadIds.length > 0
    ? await Project.find({ teamId: { $in: squadIds }, isDeleted: false })
        .select('name code status priority progress startDate targetDate deadline teamId managerId')
        .populate('managerId', 'name employeeCode email avatar')
        .lean()
    : [];

  // 4. Tasks assigned to current user on these projects
  const projectIds = projects.map((p) => p._id);
  const myTasks = projectIds.length > 0
    ? await Task.find({
        projectId: { $in: projectIds },
        $or: [{ assigneeIds: userEmpId }, { assigneeId: userEmpId }],
        isDeleted: false
      })
        .select('title taskCode status priority progress startDate dueDate projectId assigneeIds assigneeId')
        .populate('projectId', 'name code teamId')
        .sort({ dueDate: 1, priority: -1 })
        .lean()
    : [];

  // 5. Line subordinates (Module M4 Direct Reports)
  const directReports = await Employee.find({
    managerId: userEmpId,
    isDeleted: false
  })
    .select('name employeeCode email phone joiningDate status departmentId designationId shiftId avatar')
    .populate('departmentId', 'name code')
    .populate('designationId', 'title grade')
    .populate('shiftId', 'name startTime endTime type isCrossMidnight')
    .sort({ name: 1 })
    .lean();

  // 6. Enrich squads with calculated properties
  const enrichedSquads = squads.map((squad) => {
    const isLeader = squad.leaderId?._id?.toString() === userEmpId.toString();
    const myMemberDoc = squad.members?.find(
      (m) => m.employeeId?._id?.toString() === userEmpId.toString() && m.status === 'active'
    );
    const myRole = isLeader ? 'Leader' : (myMemberDoc?.role || 'Member');
    const squadProjects = projects.filter((p) => p.teamId?.toString() === squad._id.toString());
    const squadMyTasks = myTasks.filter((t) => t.projectId?.teamId?.toString() === squad._id.toString());
    const activeMembers = squad.members?.filter((m) => m.status === 'active') || [];

    return {
      ...squad,
      isLeader,
      myRole,
      assignedProjects: squadProjects,
      myTasks: squadMyTasks,
      stats: {
        totalMembers: activeMembers.length,
        totalProjects: squadProjects.length,
        activeProjects: squadProjects.filter((p) => ['active', 'in_progress'].includes(p.status)).length,
        myPendingTasks: squadMyTasks.filter((t) => t.status !== 'completed').length,
        myCompletedTasks: squadMyTasks.filter((t) => t.status === 'completed').length
      }
    };
  });

  return {
    employee: currentEmployee
      ? {
          _id: currentEmployee._id,
          name: currentEmployee.name,
          employeeCode: currentEmployee.employeeCode,
          avatar: currentEmployee.avatar || '',
          department: currentEmployee.departmentId?.name || '',
          designation: currentEmployee.designationId?.title || ''
        }
      : null,
    squads: enrichedSquads,
    // Flat card shape (same as GET /teams/my) — TeamMemberCard and the Day/Night shift filter read these
    directReports: directReports.map((emp) => ({
      _id: emp._id,
      name: emp.name,
      employeeCode: emp.employeeCode,
      email: emp.email || '',
      phone: emp.phone || '',
      avatar: emp.avatar || '',
      joiningDate: emp.joiningDate,
      status: emp.status,
      department: emp.departmentId?.name || '',
      designation: emp.designationId?.title || '',
      grade: emp.designationId?.grade || 'Mid',
      shift: emp.shiftId
        ? {
            name: emp.shiftId.name,
            startTime: emp.shiftId.startTime,
            endTime: emp.shiftId.endTime,
            type: emp.shiftId.type,
            isCrossMidnight: emp.shiftId.isCrossMidnight
          }
        : null
    })),
    isLineManager: directReports.length > 0,
    stats: {
      totalSquads: enrichedSquads.length,
      ledSquadsCount: enrichedSquads.filter((s) => s.isLeader).length,
      memberSquadsCount: enrichedSquads.filter((s) => !s.isLeader).length,
      totalDirectReports: directReports.length
    }
  };
};
