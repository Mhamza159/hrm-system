/**
 * @file activity.service.js
 * @description Domain Business Logic for Project, Task, and Team Audit Timelines.
 * 
 * SPECIFICATION & AUDIT GOVERNANCE:
 * - Module: M22 Project & Team Management (Plan 42-07)
 * - Source of Truth: Central immutable AuditLog collection
 * - Aggregation: Chronological event timeline with actor resolution and diff metadata
 */

import mongoose from 'mongoose';
import { AuditLog } from '../../models/auditLog.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Team } from '../../models/team.model.js';
import { ApiError } from '../../utils/ApiError.js';

/**
 * 1. GET PROJECT ACTIVITIES
 * Aggregates audit entries for the project charter itself, plus its constituent tasks, attachments, and comments.
 */
export const getProjectActivities = async ({ projectId, query = {} }) => {
  const project = await Project.findOne({ _id: projectId, isDeleted: false }).select('_id name code').lean();
  if (!project) {
    throw new ApiError(404, 'Project not found');
  }

  const page = Math.max(1, parseInt(query.page || 1, 10));
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || 50, 10)));
  const skip = (page - 1) * limit;

  // Find all task IDs within this project to aggregate task events into the project timeline
  const projectTasks = await Task.find({ projectId, isDeleted: false }).select('_id').lean();
  const taskIds = projectTasks.map((t) => t._id);

  const filter = {
    $or: [
      { targetModel: 'Project', targetId: new mongoose.Types.ObjectId(projectId) },
      { targetModel: 'Task', targetId: { $in: taskIds } },
      { 'details.projectId': String(projectId) },
      { 'details.projectId': new mongoose.Types.ObjectId(projectId) },
      { 'details.targetId': String(projectId) },
      { 'details.targetId': new mongoose.Types.ObjectId(projectId) }
    ]
  };

  if (query.action) {
    filter.action = query.action.toUpperCase();
  }
  if (query.category) {
    filter.category = query.category.toUpperCase();
  }

  const [data, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actorId', 'name email avatar roles')
      .lean(),
    AuditLog.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1
    }
  };
};

/**
 * 2. GET TASK ACTIVITIES
 * Returns chronological timeline of modifications, subtask toggles, approvals, and attachments for a task.
 */
export const getTaskActivities = async ({ taskId, query = {} }) => {
  const task = await Task.findOne({ _id: taskId, isDeleted: false }).select('_id title taskCode').lean();
  if (!task) {
    throw new ApiError(404, 'Task not found');
  }

  const page = Math.max(1, parseInt(query.page || 1, 10));
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || 50, 10)));
  const skip = (page - 1) * limit;

  const filter = {
    $or: [
      { targetModel: 'Task', targetId: new mongoose.Types.ObjectId(taskId) },
      { 'details.taskId': String(taskId) },
      { 'details.taskId': new mongoose.Types.ObjectId(taskId) },
      { 'details.targetId': String(taskId) },
      { 'details.targetId': new mongoose.Types.ObjectId(taskId) }
    ]
  };

  if (query.action) {
    filter.action = query.action.toUpperCase();
  }

  const [data, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actorId', 'name email avatar roles')
      .lean(),
    AuditLog.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1
    }
  };
};

/**
 * 3. GET TEAM ACTIVITIES
 * Returns chronological timeline of squad creation, membership assignments, leader updates, and archives.
 */
export const getTeamActivities = async ({ teamId, query = {} }) => {
  const team = await Team.findOne({ _id: teamId, isDeleted: false }).select('_id name code').lean();
  if (!team) {
    throw new ApiError(404, 'Team not found');
  }

  const page = Math.max(1, parseInt(query.page || 1, 10));
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || 50, 10)));
  const skip = (page - 1) * limit;

  const filter = {
    $or: [
      { targetModel: 'Team', targetId: new mongoose.Types.ObjectId(teamId) },
      { 'details.teamId': String(teamId) },
      { 'details.teamId': new mongoose.Types.ObjectId(teamId) },
      { 'details.targetId': String(teamId) },
      { 'details.targetId': new mongoose.Types.ObjectId(teamId) }
    ]
  };

  if (query.action) {
    filter.action = query.action.toUpperCase();
  }

  const [data, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actorId', 'name email avatar roles')
      .lean(),
    AuditLog.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1
    }
  };
};
