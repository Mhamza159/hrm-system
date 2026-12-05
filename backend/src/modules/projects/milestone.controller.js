/**
 * @file milestone.controller.js
 * @description Express Controller handlers for Project Milestones.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Standard Response Envelope: { success, statusCode, data, message, meta }
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as milestoneService from './milestone.service.js';

export const createMilestone = asyncHandler(async (req, res) => {
  const milestone = await milestoneService.createMilestone({
    projectId: req.params.projectId,
    milestoneData: req.body,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(201).json({
    success: true,
    statusCode: 201,
    data: milestone,
    message: 'Milestone created successfully.'
  });
});

export const getMilestones = asyncHandler(async (req, res) => {
  const milestones = await milestoneService.getMilestones({
    projectId: req.params.projectId,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: milestones,
    message: 'Milestones retrieved successfully.'
  });
});

export const getMilestoneById = asyncHandler(async (req, res) => {
  const milestone = await milestoneService.getMilestoneById(req.params.id, { user: req.user, scope: req.permissionScope || 'all' });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: milestone,
    message: 'Milestone retrieved successfully.'
  });
});

export const updateMilestone = asyncHandler(async (req, res) => {
  const milestone = await milestoneService.updateMilestone({
    id: req.params.id,
    updateData: req.body,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: milestone,
    message: 'Milestone updated successfully.'
  });
});

export const deleteMilestone = asyncHandler(async (req, res) => {
  const result = await milestoneService.deleteMilestone({
    id: req.params.id,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    message: result.message
  });
});
