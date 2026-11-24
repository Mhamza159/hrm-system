/**
 * @file milestone.service.js
 * @description Business logic service for Project Milestones, delivery stages, and progress rollup.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Invariants:
 *   1. Milestones belong strictly to active projects.
 *   2. Progress (0-100%) dynamically aggregates tasks assigned to this milestone.
 *   3. If all tasks reach 100%, status updates to 'achieved' if still pending or in_progress.
 */

import { Milestone } from '../../models/milestone.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';

/**
 * Creates a new Milestone under a Project.
 */
export const createMilestone = async ({ projectId, milestoneData, user, ipAddress, userAgent }) => {
  const project = await Project.findById(projectId);
  if (!project || project.status === 'archived') {
    throw new ApiError(404, 'Project not found or is archived');
  }

  const existingCode = await Milestone.findOne({
    projectId,
    code: milestoneData.code.toUpperCase(),
    isDeleted: false
  });
  if (existingCode) {
    throw new ApiError(409, `Milestone with code "${milestoneData.code.toUpperCase()}" already exists in this project`);
  }

  const milestone = await Milestone.create({
    ...milestoneData,
    projectId,
    code: milestoneData.code.toUpperCase()
  });

  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Milestone',
    resourceId: milestone._id,
    description: `Created milestone "${milestone.name}" (${milestone.code}) in project "${project.name}"`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });

  return milestone;
};

/**
 * Retrieves all active milestones for a project, sorted by order and dueDate.
 */
export const getMilestones = async ({ projectId }) => {
  const milestones = await Milestone.find({
    projectId,
    isDeleted: false
  })
    .sort({ order: 1, dueDate: 1 })
    .lean();

  return milestones;
};

/**
 * Retrieves a single milestone by ID.
 */
export const getMilestoneById = async (id) => {
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false })
    .populate('projectId', 'name code status')
    .lean();

  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }
  return milestone;
};

/**
 * Updates a milestone.
 */
export const updateMilestone = async ({ id, updateData, user, ipAddress, userAgent }) => {
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false });
  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }

  if (updateData.code && updateData.code.toUpperCase() !== milestone.code) {
    const existing = await Milestone.findOne({
      _id: { $ne: id },
      projectId: milestone.projectId,
      code: updateData.code.toUpperCase(),
      isDeleted: false
    });
    if (existing) {
      throw new ApiError(409, `Milestone code "${updateData.code.toUpperCase()}" already exists in this project`);
    }
    updateData.code = updateData.code.toUpperCase();
  }

  if (updateData.status === 'achieved' && !milestone.achievedAt) {
    updateData.achievedAt = new Date();
    updateData.progress = 100;
  }

  Object.assign(milestone, updateData);
  await milestone.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Milestone',
    resourceId: milestone._id,
    description: `Updated milestone "${milestone.name}" (${milestone.code})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });

  return milestone;
};

/**
 * Soft deletes a milestone.
 */
export const deleteMilestone = async ({ id, user, ipAddress, userAgent }) => {
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false });
  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }

  milestone.isDeleted = true;
  await milestone.save();

  // Unlink tasks assigned to this milestone
  await Task.updateMany(
    { milestoneId: id },
    { $set: { milestoneId: null } }
  );

  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Milestone',
    resourceId: milestone._id,
    description: `Soft-deleted milestone "${milestone.name}" (${milestone.code})`,
    ipAddress,
    userAgent
  });

  broadcastCacheInvalidation({ entity: 'Project' });

  return { message: 'Milestone deleted successfully' };
};

/**
 * Recalculates milestone progress based on assigned tasks.
 */
export const recalculateMilestoneProgress = async (milestoneId) => {
  if (!milestoneId) return;

  const milestone = await Milestone.findOne({ _id: milestoneId, isDeleted: false });
  if (!milestone) return;

  const tasks = await Task.find({
    milestoneId,
    isDeleted: false
  }).select('progress status');

  if (tasks.length === 0) {
    milestone.progress = 0;
    await milestone.save();
    return;
  }

  const totalProgress = tasks.reduce((sum, t) => sum + (t.progress || 0), 0);
  const avgProgress = Math.round(totalProgress / tasks.length);

  milestone.progress = avgProgress;

  if (avgProgress === 100 && milestone.status !== 'achieved') {
    milestone.status = 'achieved';
    milestone.achievedAt = new Date();
  } else if (avgProgress < 100 && milestone.status === 'achieved') {
    milestone.status = 'in_progress';
    milestone.achievedAt = null;
  }

  await milestone.save();
};
