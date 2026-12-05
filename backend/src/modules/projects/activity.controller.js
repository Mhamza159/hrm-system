/**
 * @file activity.controller.js
 * @description Controller Handlers for Activity Timeline Endpoints.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-07)
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import * as activityService from './activity.service.js';
import { Task } from '../../models/task.model.js';
import { Team } from '../../models/team.model.js';
import { assertProjectInScope } from './project.service.js';
import { assertTaskInScope } from './task.service.js';
import { assertTeamInScope } from './team.service.js';

// A timeline shows what happened on a record, so it is visible only to those who may see the record
const scopeOf = (req) => req.permissionScope || 'all';

export const getProjectActivities = asyncHandler(async (req, res) => {
  await assertProjectInScope(req.params.id, req.user, scopeOf(req));
  const result = await activityService.getProjectActivities({
    projectId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Project activity timeline retrieved successfully'));
});

export const getTaskActivities = asyncHandler(async (req, res) => {
  const task = await Task.findOne({ _id: req.params.id, isDeleted: false }).select('projectId assigneeIds reporterId subtasks').lean();
  if (task) await assertTaskInScope(task, req.user, scopeOf(req), { view: true });
  const result = await activityService.getTaskActivities({
    taskId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Task activity timeline retrieved successfully'));
});

export const getTeamActivities = asyncHandler(async (req, res) => {
  const team = await Team.findOne({ _id: req.params.id, isDeleted: false }).select('leaderId members departmentId').lean();
  if (team) await assertTeamInScope(team, req.user, scopeOf(req));
  const result = await activityService.getTeamActivities({
    teamId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Team activity timeline retrieved successfully'));
});
