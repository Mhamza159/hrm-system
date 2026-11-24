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

export const getProjectActivities = asyncHandler(async (req, res) => {
  const result = await activityService.getProjectActivities({
    projectId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Project activity timeline retrieved successfully'));
});

export const getTaskActivities = asyncHandler(async (req, res) => {
  const result = await activityService.getTaskActivities({
    taskId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Task activity timeline retrieved successfully'));
});

export const getTeamActivities = asyncHandler(async (req, res) => {
  const result = await activityService.getTeamActivities({
    teamId: req.params.id,
    query: req.query
  });

  return res
    .status(200)
    .json(new ApiResponse(200, result, 'Team activity timeline retrieved successfully'));
});
