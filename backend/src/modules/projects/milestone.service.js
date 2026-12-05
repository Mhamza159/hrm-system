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
import { Employee } from '../../models/employee.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { normalizeToUtcMidnight, assertProjectInScope } from './project.service.js';

// Fields a milestone form may set; its project and deletion are not among them
const MILESTONE_FIELDS = ['name', 'code', 'description', 'ownerId', 'startDate', 'dueDate', 'priority', 'status', 'order', 'deliverables', 'dependencies'];

export const generateMilestoneCode = async (projectId) => {
  const latest = await Milestone.findOne({
    projectId,
    code: /^MS-\d{3,}$/
  })
    .sort({ code: -1 })
    .select('code')
    .lean();

  let seq = 1;
  if (latest?.code) {
    const num = parseInt(latest.code.replace('MS-', ''), 10);
    if (!isNaN(num)) seq = num + 1;
  }
  return `MS-${String(seq).padStart(3, '0')}`;
};

/**
 * Creates a new Milestone under a Project.
 */
export const createMilestone = async ({ projectId, milestoneData, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findById(projectId);
  if (!project || project.status === 'archived') {
    throw new ApiError(404, 'Project not found or is archived');
  }

  if (scope === 'department') {
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId || String(project.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'You can only create milestones in projects within your department');
    }
  }

  let milestoneCode = milestoneData.code ? milestoneData.code.trim().toUpperCase() : '';
  if (!milestoneCode) {
    milestoneCode = await generateMilestoneCode(projectId);
  }

  const existingCode = await Milestone.findOne({
    projectId,
    code: milestoneCode,
    isDeleted: false
  });
  if (existingCode) {
    throw new ApiError(409, `Milestone with code "${milestoneCode}" already exists in this project`);
  }

  if (milestoneData.ownerId) {
    const owner = await Employee.findOne({ _id: milestoneData.ownerId, isDeleted: false, status: 'Active' });
    if (!owner) {
      throw new ApiError(400, 'Selected milestone owner does not exist or is inactive');
    }
  }

  const normalizedStart = milestoneData.startDate ? normalizeToUtcMidnight(milestoneData.startDate) : null;
  const normalizedDue = milestoneData.dueDate ? normalizeToUtcMidnight(milestoneData.dueDate) : null;
  if (normalizedStart && normalizedDue && normalizedDue < normalizedStart) {
    throw new ApiError(400, 'Target due date cannot be earlier than start date');
  }

  const milestone = await Milestone.create({
    ...milestoneData,
    projectId,
    code: milestoneCode,
    startDate: normalizedStart,
    dueDate: normalizedDue,
    priority: milestoneData.priority || 'medium',
    deliverables: Array.isArray(milestoneData.deliverables) ? milestoneData.deliverables : [],
    dependencies: Array.isArray(milestoneData.dependencies) ? milestoneData.dependencies : []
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

  return await Milestone.findById(milestone._id)
    .populate('ownerId', 'name employeeCode avatar designationId departmentId')
    .populate('dependencies', 'name code status dueDate')
    .lean();
};

/**
 * Retrieves all active milestones for a project, sorted by order and dueDate.
 */
export const getMilestones = async ({ projectId, user, scope = 'all' }) => {
  if (user) await assertProjectInScope(projectId, user, scope);
  const milestones = await Milestone.find({
    projectId,
    isDeleted: false
  })
    .populate({
      path: 'ownerId',
      select: 'name employeeCode avatar designationId departmentId',
      populate: [
        { path: 'designationId', select: 'title code' },
        { path: 'departmentId', select: 'name code' }
      ]
    })
    .populate('dependencies', 'name code status dueDate progress')
    .sort({ order: 1, dueDate: 1 })
    .lean();

  const milestoneIds = milestones.map((m) => m._id);
  const tasks = await Task.find({
    milestoneId: { $in: milestoneIds },
    isDeleted: false
  }).select('milestoneId status progress');

  const taskStatsMap = {};
  for (const t of tasks) {
    const mid = String(t.milestoneId);
    if (!taskStatsMap[mid]) taskStatsMap[mid] = { total: 0, completed: 0 };
    taskStatsMap[mid].total += 1;
    if (t.status === 'completed') taskStatsMap[mid].completed += 1;
  }

  return milestones.map((m) => ({
    ...m,
    taskStats: taskStatsMap[String(m._id)] || { total: 0, completed: 0 }
  }));
};

/**
 * Retrieves a single milestone by ID.
 */
export const getMilestoneById = async (id, { user, scope = 'all' } = {}) => {
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false })
    .populate('projectId', 'name code status departmentId')
    .populate({
      path: 'ownerId',
      select: 'name employeeCode avatar designationId departmentId',
      populate: [
        { path: 'designationId', select: 'title code' },
        { path: 'departmentId', select: 'name code' }
      ]
    })
    .populate('dependencies', 'name code status dueDate progress')
    .lean();

  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }
  if (user) await assertProjectInScope(milestone.projectId?._id || milestone.projectId, user, scope);

  const tasks = await Task.find({
    milestoneId: id,
    isDeleted: false
  }).select('title taskCode status priority progress dueDate');

  return {
    ...milestone,
    tasks
  };
};

/**
 * Updates a milestone.
 */
export const updateMilestone = async ({ id, updateData: rawUpdate, user, scope = 'all', ipAddress, userAgent }) => {
  const updateData = Object.fromEntries(Object.entries(rawUpdate || {}).filter(([k, v]) => MILESTONE_FIELDS.includes(k) && v !== undefined));
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false });
  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }

  if (scope === 'department') {
    const project = await Project.findById(milestone.projectId).select('departmentId').lean();
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId || String(project?.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'You can only update milestones in projects within your department');
    }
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

  if (updateData.ownerId) {
    const owner = await Employee.findOne({ _id: updateData.ownerId, isDeleted: false, status: 'Active' });
    if (!owner) {
      throw new ApiError(400, 'Selected milestone owner does not exist or is inactive');
    }
  }

  // Prevent self dependency
  if (Array.isArray(updateData.dependencies)) {
    if (updateData.dependencies.some((d) => String(d) === String(id))) {
      throw new ApiError(400, 'A milestone cannot depend on itself');
    }
    const sameProject = await Milestone.countDocuments({ _id: { $in: updateData.dependencies }, projectId: milestone.projectId, isDeleted: false });
    if (sameProject !== new Set(updateData.dependencies.map(String)).size) {
      throw new ApiError(400, 'A milestone can only depend on milestones of the same project');
    }
  }

  const nextStart = updateData.startDate !== undefined
    ? (updateData.startDate ? normalizeToUtcMidnight(updateData.startDate) : null)
    : milestone.startDate;
  const nextDue = updateData.dueDate !== undefined
    ? (updateData.dueDate ? normalizeToUtcMidnight(updateData.dueDate) : null)
    : milestone.dueDate;

  if (nextStart && nextDue && nextDue < nextStart) {
    throw new ApiError(400, 'Target due date cannot be earlier than start date');
  }
  if (updateData.startDate !== undefined) updateData.startDate = nextStart;
  if (updateData.dueDate !== undefined) updateData.dueDate = nextDue;

  if (updateData.status === 'achieved' && !milestone.achievedAt) {
    updateData.achievedAt = new Date();
    updateData.progress = 100;
  } else if (updateData.status && updateData.status !== 'achieved') {
    updateData.achievedAt = null;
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

  return await Milestone.findById(milestone._id)
    .populate({
      path: 'ownerId',
      select: 'name employeeCode avatar designationId departmentId',
      populate: [
        { path: 'designationId', select: 'title code' },
        { path: 'departmentId', select: 'name code' }
      ]
    })
    .populate('dependencies', 'name code status dueDate progress')
    .lean();
};

/**
 * Soft deletes a milestone.
 */
export const deleteMilestone = async ({ id, user, scope = 'all', ipAddress, userAgent }) => {
  const milestone = await Milestone.findOne({ _id: id, isDeleted: false });
  if (!milestone) {
    throw new ApiError(404, 'Milestone not found');
  }

  if (scope === 'department') {
    const project = await Project.findById(milestone.projectId).select('departmentId').lean();
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId || String(project?.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'You can only delete milestones in projects within your department');
    }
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
