/**
 * @file team.controller.js
 * @description Controller Handlers for Team Management Endpoints.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Controller Layer (HTTP Request parsing & standard response envelope)
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as teamService from './team.service.js';

export const createTeam = asyncHandler(async (req, res) => {
  const team = await teamService.createTeam({
    teamData: req.body,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(201).json({
    success: true,
    statusCode: 201,
    data: team,
    message: 'Team chartered successfully with assigned leader and initial members'
  });
});

export const getTeams = asyncHandler(async (req, res) => {
  const result = await teamService.getTeams({
    query: req.query,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: result.teams,
    meta: result.meta,
    message: 'Teams retrieved successfully'
  });
});

export const getTeamById = asyncHandler(async (req, res) => {
  const team = await teamService.getTeamById({
    id: req.params.id,
    scope: req.permissionScope || 'all',
    user: req.user
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: team,
    message: 'Team charter retrieved successfully'
  });
});

export const updateTeam = asyncHandler(async (req, res) => {
  const team = await teamService.updateTeam({
    id: req.params.id,
    updateData: req.body,
    scope: req.permissionScope || 'all',
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: team,
    message: 'Team charter updated successfully'
  });
});

export const manageTeamMembership = asyncHandler(async (req, res) => {
  const team = await teamService.manageTeamMembership({
    id: req.params.id,
    action: req.body.action,
    employeeId: req.body.employeeId,
    role: req.body.role,
    reason: req.body.reason,
    scope: req.permissionScope || 'all',
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: team,
    message: `Team membership successfully updated (${req.body.action})`
  });
});

export const archiveTeam = asyncHandler(async (req, res) => {
  const team = await teamService.archiveTeam({
    id: req.params.id,
    reason: req.body?.reason || '',
    scope: req.permissionScope || 'all',
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: team,
    message: 'Team successfully archived'
  });
});

export const restoreTeam = asyncHandler(async (req, res) => {
  const team = await teamService.restoreTeam({
    id: req.params.id,
    scope: req.permissionScope || 'all',
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: team,
    message: 'Team successfully restored to active roster'
  });
});

export const getTeamDashboard = asyncHandler(async (req, res) => {
  const dashboard = await teamService.getTeamDashboard({
    id: req.params.id,
    scope: req.permissionScope || 'all',
    user: req.user
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: dashboard,
    message: 'Team dashboard telemetry retrieved successfully'
  });
});

export const getMyTeams = asyncHandler(async (req, res) => {
  const data = await teamService.getMyTeams({ user: req.user });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data,
    message: 'User teams retrieved successfully'
  });
});

export const getMyTeamOverview = asyncHandler(async (req, res) => {
  const data = await teamService.getMyTeamOverview({ user: req.user });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data,
    message: 'User team overview retrieved successfully'
  });
});

export const getMyTeamTasks = asyncHandler(async (req, res) => {
  const scope = req.permissionScope || 'own';

  const data = await teamService.getMyTeamTasks({
    teamId: req.params.id,
    user: req.user,
    scope
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data,
    message: 'Team tasks retrieved successfully'
  });
});
