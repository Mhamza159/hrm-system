/**
 * @file entityAccess.js
 * @description Who may see or manage the record a comment or attachment hangs on.
 *
 * Comments and attachments are reached through their own routes (comment.create,
 * attachment.upload...), so the parent's own rule has to be applied here: you can read or add
 * to a project, task, subtask or team only if you can see it under your project.view /
 * task.view / team.view grant, and manage someone else's comment or file only if you hold the
 * matching manage permission over that same record.
 */

import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Team } from '../../models/team.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { buildAbilityForUser, getEffectiveScopeForAction } from '../../middlewares/checkPermission.js';
import { assertProjectInScope } from './project.service.js';
import { assertTaskInScope } from './task.service.js';
import { assertTeamInScope } from './team.service.js';

const KIND = { Project: 'project', Task: 'task', Subtask: 'task', Team: 'team' };

/** The scope a user holds for an action, or null when they hold no such grant at all */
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

const loadParent = async (entityType, entityId) => {
  if (entityType === 'Project') return Project.findOne({ _id: entityId, isDeleted: false }).select('_id departmentId').lean();
  if (entityType === 'Task') return Task.findOne({ _id: entityId, isDeleted: false }).select('projectId assigneeIds reporterId subtasks').lean();
  if (entityType === 'Subtask') return Task.findOne({ 'subtasks._id': entityId, isDeleted: false }).select('projectId assigneeIds reporterId subtasks').lean();
  if (entityType === 'Team') return Team.findOne({ _id: entityId, isDeleted: false }).select('leaderId members departmentId').lean();
  throw new ApiError(400, `Unsupported entity type: ${entityType}`);
};

const checkScope = async (entityType, parent, user, scope, write) => {
  if (entityType === 'Project') return assertProjectInScope(parent._id, user, scope);
  if (entityType === 'Team') return assertTeamInScope(parent, user, scope, { write });
  return assertTaskInScope(parent, user, scope, { view: !write });
};

/** 403 unless the user may see the record (and so read or add comments and files on it) */
export const assertCanSeeEntity = async (entityType, entityId, user) => {
  const kind = KIND[entityType];
  if (!kind) throw new ApiError(400, `Unsupported entity type: ${entityType}`);
  const parent = await loadParent(entityType, entityId);
  if (!parent) throw new ApiError(404, `${entityType} not found or has been deleted`);
  const scope = scopeFor(user, `${kind}.view`);
  if (!scope) throw new ApiError(403, `You do not have permission to view this ${entityType.toLowerCase()}`);
  await checkScope(entityType, parent, user, scope, false);
  return parent;
};

/** True when the user holds the manage permission for this record inside their scope */
export const canManageEntity = async (entityType, entityId, user) => {
  if (isUserSuperAdmin(user)) return true;
  const kind = KIND[entityType];
  if (!kind) return false;
  const scope = scopeFor(user, `${kind}.manage`);
  if (!scope) return false;
  const parent = await loadParent(entityType, entityId);
  if (!parent) return false;
  return checkScope(entityType, parent, user, scope, true).then(() => true, () => false);
};
