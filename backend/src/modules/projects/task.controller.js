/**
 * @file task.controller.js
 * @description Express Controller handlers for Task & Subtask operations.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 * - Standard Response Envelope: { success, statusCode, data, message, meta }
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as taskService from './task.service.js';
import { getEffectiveScopeForAction } from '../../middlewares/checkPermission.js';

export const createTask = asyncHandler(async (req, res) => {
  const task = await taskService.createTask({
    taskData: req.body,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(201).json({
    success: true,
    statusCode: 201,
    data: task,
    message: 'Task created successfully.'
  });
});

export const getTasks = asyncHandler(async (req, res) => {
  const result = await taskService.getTasks({
    query: req.query,
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: result.data,
    meta: result.meta,
    message: 'Tasks retrieved successfully.'
  });
});

export const getTaskById = asyncHandler(async (req, res) => {
  const task = await taskService.getTaskById(req.params.id, {
    user: req.user,
    scope: req.permissionScope || 'all'
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: 'Task retrieved successfully.'
  });
});

export const updateTask = asyncHandler(async (req, res) => {
  // The route admits task.manage OR task.view (so assignees can move their own cards). A view-only
  // holder must never inherit edit rights from their view scope: confine them to 'own'
  // (assignee → status only, reporter → own task).
  const isManageAll = req.ability?.can('manage', 'all');
  const canManage = isManageAll || req.ability?.can('task.manage', 'all');
  // Edit scope comes from task.manage alone, never from a wider task.view scope
  const scope = isManageAll ? 'all' : canManage ? (getEffectiveScopeForAction(req.user, 'task.manage') || 'own') : 'own';
  const task = await taskService.updateTask({
    id: req.params.id,
    updateData: req.body,
    user: req.user,
    scope,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: 'Task updated successfully.'
  });
});

export const toggleSubtask = asyncHandler(async (req, res) => {
  const task = await taskService.toggleSubtask({
    id: req.params.id,
    subtaskId: req.params.subtaskId,
    isCompleted: req.body?.isCompleted,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: 'Subtask toggled successfully.'
  });
});

export const manageSubtasks = asyncHandler(async (req, res) => {
  const task = await taskService.manageSubtasks({
    id: req.params.id,
    subtasks: req.body.subtasks,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: 'Subtasks updated successfully.'
  });
});

export const submitTaskForReview = asyncHandler(async (req, res) => {
  const task = await taskService.submitTaskForReview({
    id: req.params.id,
    notes: req.body?.notes,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: 'Task submitted for review successfully.'
  });
});

export const approveTask = asyncHandler(async (req, res) => {
  const task = await taskService.approveTask({
    id: req.params.id,
    approved: req.body.approved,
    notes: req.body.notes,
    user: req.user,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message: req.body.approved ? 'Task approved successfully.' : 'Task returned for rework.'
  });
});

export const decideTaskReview = asyncHandler(async (req, res) => {
  const task = await taskService.decideTaskReview({
    id: req.params.id,
    decision: req.body.decision,
    notes: req.body.notes,
    user: req.user,
    scope: req.permissionScope || 'all',
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  const message =
    req.body.decision === 'approve'
      ? 'Task approved successfully.'
      : req.body.decision === 'changes_requested'
      ? 'Task returned for rework.'
      : 'Task rejected successfully.';

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: task,
    message
  });
});

export const deleteTask = asyncHandler(async (req, res) => {
  const result = await taskService.deleteTask({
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

export const processRecurringTasks = asyncHandler(async (req, res) => {
  const generatedTasks = await taskService.processRecurringTasks({
    user: req.user
  });

  res.status(200).json({
    success: true,
    statusCode: 200,
    data: generatedTasks,
    message: `Processed recurring tasks: ${generatedTasks.length} instance(s) generated.`
  });
});
