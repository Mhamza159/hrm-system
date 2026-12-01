/**
 * @file task.service.js
 * @description Domain Business Logic for Tasks, Subtasks, Multi-Assignees, and Cascading Progress.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 * - Layer: Service Layer (Business rules, validations, database interactions, audit logs)
 * - Invariants:
 *   1. Subtask deadline <= parent task deadline.
 *   2. Subtask completions calculate task progress; task completions cascade to recalculate project progress.
 *   3. Approval workflow strictly enforced: requiresApproval=true routes completion to 'in_review'.
 *   4. Zero permanent delete: soft-deletion preserves audit trails.
 */

import mongoose from 'mongoose';
import { Task } from '../../models/task.model.js';
import { Project } from '../../models/project.model.js';
import { Employee } from '../../models/employee.model.js';
import { Team } from '../../models/team.model.js';
import { Timesheet } from '../../models/timesheet.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { recalculateProjectProgress } from './project.service.js';
import {
  notifyTaskAssigned,
  notifyTaskReviewRequested,
  notifyTaskApprovalDecision,
  notifyTaskStatusChanged
} from './projectNotification.service.js';
import {
  validateNoCircularDependency,
  validatePredecessorsCompleted
} from './dependency.service.js';
import { recalculateMilestoneProgress } from './milestone.service.js';
import { generateRecurringTasks } from './recurringTask.service.js';

/**
 * Computes completion progress percentage for a task.
 */
export const computeTaskProgress = (task) => {
  if (task.status === 'completed') return 100;
  if (!task.subtasks || task.subtasks.length === 0) {
    if (task.status === 'in_review') return 90;
    if (task.status === 'in_progress') return 50;
    return 0;
  }
  const completedCount = task.subtasks.filter((s) => s.isCompleted).length;
  return Math.round((completedCount / task.subtasks.length) * 100);
};

/**
 * Generates an auto-incremented task code based on the project code (e.g. PRJ-2026-001-T01).
 */
export const generateTaskCode = async (project) => {
  const prefix = `${project.code}-T`;
  const count = await Task.countDocuments({ projectId: project._id });
  let seq = count + 1;
  let code = `${prefix}${String(seq).padStart(2, '0')}`;

  while (await Task.findOne({ taskCode: code, isDeleted: false })) {
    seq += 1;
    code = `${prefix}${String(seq).padStart(2, '0')}`;
  }
  return code;
};

/**
 * Resolves linked employee ID for a given user.
 */
const resolveEmployeeId = async (user) => {
  if (user?.employeeId?._id) return user.employeeId._id;
  if (user?.employeeId && mongoose.isValidObjectId(user.employeeId)) return user.employeeId;
  const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('_id');
  return emp?._id || null;
};

// =========================================================================
// 1. CREATE TASK
// =========================================================================
export const createTask = async ({ taskData, user, scope = 'all', ipAddress, userAgent }) => {
  const project = await Project.findOne({ _id: taskData.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Selected project does not exist or has been archived');
  }

  // PBAC Scope Check
  if (scope === 'department') {
    const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!actorEmp?.departmentId || String(project.departmentId) !== String(actorEmp.departmentId)) {
      throw new ApiError(403, 'You can only create tasks for projects within your department');
    }
  }

  // Date range check
  if (taskData.startDate && taskData.dueDate && new Date(taskData.dueDate) < new Date(taskData.startDate)) {
    throw new ApiError(400, 'Due date cannot be earlier than start date');
  }

  // Validate assignees
  if (taskData.assigneeIds && taskData.assigneeIds.length > 0) {
    const existingEmployeesCount = await Employee.countDocuments({
      _id: { $in: taskData.assigneeIds },
      isDeleted: false
    });
    if (existingEmployeesCount !== taskData.assigneeIds.length) {
      throw new ApiError(400, 'One or more assigned employees do not exist or are inactive');
    }
  }

  // Validate subtask deadlines against parent task deadline
  if (taskData.dueDate && taskData.subtasks && taskData.subtasks.length > 0) {
    const taskDue = new Date(taskData.dueDate);
    for (const sub of taskData.subtasks) {
      if (sub.dueDate && new Date(sub.dueDate) > taskDue) {
        throw new ApiError(400, `Subtask "${sub.title}" deadline cannot exceed parent task deadline`);
      }
    }
  }

  // Auto-generate task code if not explicitly provided
  let taskCode = taskData.taskCode ? taskData.taskCode.trim().toUpperCase() : '';
  if (!taskCode) {
    taskCode = await generateTaskCode(project);
  } else {
    const existingCode = await Task.findOne({ taskCode, isDeleted: false });
    if (existingCode) {
      throw new ApiError(409, `Task with code "${taskCode}" already exists`);
    }
  }

  if (taskData.isRecurring && taskData.recurrence?.frequency && !taskData.recurrence?.nextRunDate) {
    taskData.recurrence.nextRunDate = new Date();
  }

  const initialProgress = computeTaskProgress({
    status: taskData.status || 'todo',
    subtasks: taskData.subtasks || []
  });

  const task = await Task.create({
    ...taskData,
    taskCode,
    reporterId: user._id,
    progress: initialProgress
  });

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  // Audit log
  await recordAuditLog({
    actorId: user._id,
    action: 'CREATE',
    resource: 'Task',
    resourceId: task._id,
    description: `Created task "${task.title}" (${task.taskCode}) under project "${project.name}"`,
    ipAddress,
    userAgent
  });

  // Notify assignees
  if (task.assigneeIds && task.assigneeIds.length > 0) {
    await notifyTaskAssigned({
      task,
      project,
      assigneeEmployeeIds: task.assigneeIds,
      actorUser: user
    });
  }

  // Recalculate project progress
  await recalculateProjectProgress(project._id);

  broadcastCacheInvalidation({ entity: 'Task' });
  broadcastCacheInvalidation({ entity: 'Project' });

  return await getTaskById(task._id);
};

// =========================================================================
// 2. GET TASKS (WITH CASL SCOPING & FILTERS)
// =========================================================================
export const getTasks = async ({ query = {}, user, scope = 'all' }) => {
  const {
    page = 1,
    limit = 50,
    projectId,
    assigneeId,
    status,
    priority,
    search,
    overdue,
    milestoneId,
    dueDateFrom,
    dueDateTo,
    startDateFrom,
    startDateTo,
    reporterId
  } = query;
  const filter = { isDeleted: false };
  if (milestoneId) filter.milestoneId = milestoneId;

  // CASL Scoping
  if (scope === 'own') {
    const empId = await resolveEmployeeId(user);
    const orConditions = [{ reporterId: user._id }];
    if (empId) {
      orConditions.push({ assigneeIds: empId });
      orConditions.push({ 'subtasks.assigneeId': empId });
    }
    filter.$or = orConditions;
  } else if (scope === 'team') {
    const empId = await resolveEmployeeId(user);
    let teamIds = [];
    if (empId) {
      const userTeams = await Team.find({
        $or: [{ leaderId: empId }, { 'members.employeeId': empId }],
        isDeleted: false
      }).select('_id').lean();
      teamIds = userTeams.map((t) => t._id);
    }
    const teamProjects = await Project.find({ teamId: { $in: teamIds }, isDeleted: false }).select('_id').lean();
    const projectIds = teamProjects.map((p) => p._id);

    const orConditions = [{ reporterId: user._id }];
    if (empId) {
      orConditions.push({ assigneeIds: empId });
    }
    if (projectIds.length > 0) {
      orConditions.push({ projectId: { $in: projectIds } });
    }
    filter.$or = orConditions;
  } else if (scope === 'department') {
    const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId');
    if (emp?.departmentId) {
      const deptProjects = await Project.find({ departmentId: emp.departmentId, isDeleted: false }).select('_id').lean();
      filter.projectId = { $in: deptProjects.map((p) => p._id) };
    }
  }

  // Query filters
  if (projectId) filter.projectId = projectId;
  if (assigneeId) filter.assigneeIds = assigneeId;
  if (reporterId) filter.reporterId = reporterId;
  if (status) filter.status = status;
  if (priority) filter.priority = priority;

  if (overdue === true || overdue === 'true') {
    filter.dueDate = { $lt: new Date() };
    filter.status = { $nin: ['completed', 'cancelled'] };
  }
  if (dueDateFrom || dueDateTo) {
    filter.dueDate = filter.dueDate || {};
    if (dueDateFrom) filter.dueDate.$gte = new Date(dueDateFrom);
    if (dueDateTo) filter.dueDate.$lte = new Date(dueDateTo);
  }
  if (startDateFrom || startDateTo) {
    filter.startDate = filter.startDate || {};
    if (startDateFrom) filter.startDate.$gte = new Date(startDateFrom);
    if (startDateTo) filter.startDate.$lte = new Date(startDateTo);
  }

  if (search) {
    filter.$and = filter.$and || [];
    filter.$and.push({
      $or: [
        { title: { $regex: search, $options: 'i' } },
        { taskCode: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ]
    });
  }

  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10)));
  const parsedPage = Math.max(1, parseInt(page, 10));
  const skip = (parsedPage - 1) * parsedLimit;
  const [data, total] = await Promise.all([
    Task.find(filter)
      .populate('projectId', 'name code status clientId departmentId')
      .populate('milestoneId', 'name code dueDate status progress')
      .populate('dependencies.taskId', 'title taskCode status priority dueDate')
      .populate('assigneeIds', 'name employeeCode email')
      .populate('subtasks.assigneeId', 'name employeeCode')
      .populate('reporterId', 'name email')
      .populate('approvedBy', 'name email')
      .sort({ dueDate: 1, createdAt: -1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean(),
    Task.countDocuments(filter)
  ]);

  return {
    data,
    meta: {
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.ceil(total / parsedLimit) || 1
    }
  };
};

// =========================================================================
// 3. GET TASK BY ID
// =========================================================================
export const getTaskById = async (id, { user, scope = 'all' } = {}) => {
  const task = await Task.findOne({ _id: id, isDeleted: false })
    .populate({
      path: 'projectId',
      select: 'name code status clientId departmentId teamId managerId',
      populate: [
        { path: 'clientId', select: 'name companyName' },
        { path: 'departmentId', select: 'name code' },
        { path: 'managerId', select: 'name email' }
      ]
    })
    .populate('milestoneId', 'name code dueDate status progress deliverables')
    .populate('dependencies.taskId', 'title taskCode status priority dueDate progress')
    .populate({
      path: 'assigneeIds',
      select: 'name employeeCode email avatar designationId departmentId userId',
      populate: [
        { path: 'designationId', select: 'title code' },
        { path: 'departmentId', select: 'name code' }
      ]
    })
    .populate('subtasks.assigneeId', 'name employeeCode avatar')
    .populate('subtasks.completedBy', 'name employeeCode avatar')
    .populate('reporterId', 'name email avatar')
    .populate('approvedBy', 'name email avatar')
    .populate('reviewerId', 'name email avatar')
    .populate('submittedBy', 'name email avatar')
    .populate('reviewHistory.reviewerId', 'name email avatar')
    .lean();

  if (!task) {
    throw new ApiError(404, 'Task not found or has been deleted');
  }

  // CASL / PBAC Record-Level Authorization
  if (user && scope !== 'all' && !user.roles?.includes('Super Admin')) {
    if (scope === 'own') {
      const empId = await resolveEmployeeId(user);
      const isAssignee = task.assigneeIds?.some((a) => (a._id || a).toString() === empId?.toString());
      const isReporter = (task.reporterId?._id || task.reporterId)?.toString() === user._id?.toString();
      const isSubtaskAssignee = task.subtasks?.some((s) => (s.assigneeId?._id || s.assigneeId)?.toString() === empId?.toString());
      if (!isAssignee && !isReporter && !isSubtaskAssignee) {
        throw new ApiError(403, 'You do not have permission to view this task');
      }
    } else if (scope === 'department') {
      const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
      const taskDeptId = task.projectId?.departmentId?._id || task.projectId?.departmentId;
      if (emp?.departmentId && taskDeptId && emp.departmentId.toString() !== taskDeptId.toString()) {
        throw new ApiError(403, 'You do not have permission to view tasks outside your department');
      }
    } else if (scope === 'team') {
      const empId = await resolveEmployeeId(user);
      let userTeamIds = [];
      if (empId) {
        const teams = await Team.find({
          $or: [{ leaderId: empId }, { 'members.employeeId': empId }],
          isDeleted: false
        }).select('_id').lean();
        userTeamIds = teams.map((t) => t._id.toString());
      }
      const taskTeamId = task.projectId?.teamId?.toString();
      const isAssignee = task.assigneeIds?.some((a) => (a._id || a).toString() === empId?.toString());
      if (!isAssignee && (!taskTeamId || !userTeamIds.includes(taskTeamId))) {
        throw new ApiError(403, 'You do not have permission to view tasks outside your team');
      }
    }
  }

  // Populate Timesheet logs summary logged against this task
  const timesheetEntries = await Timesheet.find({ taskId: task._id, isDeleted: { $ne: true } })
    .populate('employeeId', 'name employeeCode avatar')
    .sort({ date: -1 })
    .lean();

  task.timesheets = {
    totalHours: timesheetEntries.reduce((acc, t) => acc + (t.hours || 0), 0),
    approvedHours: timesheetEntries.filter((t) => t.status === 'approved').reduce((acc, t) => acc + (t.hours || 0), 0),
    pendingHours: timesheetEntries.filter((t) => t.status === 'submitted').reduce((acc, t) => acc + (t.hours || 0), 0),
    draftHours: timesheetEntries.filter((t) => t.status === 'draft').reduce((acc, t) => acc + (t.hours || 0), 0),
    entries: timesheetEntries
  };

  return task;
};

// =========================================================================
// 4. UPDATE TASK
// =========================================================================
export const updateTask = async ({ id, updateData, user, scope = 'all', ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false });
  if (!task) throw new ApiError(404, 'Task not found');

  const previousStatus = task.status;

  // CASL / PBAC Record-Level Authorization
  if (user && scope !== 'all' && !user.roles?.includes('Super Admin')) {
    if (scope === 'own') {
      const empId = await resolveEmployeeId(user);
      const isAssignee = task.assigneeIds?.some((a) => (a._id || a).toString() === empId?.toString());
      const isReporter = (task.reporterId?._id || task.reporterId)?.toString() === user._id?.toString();
      if (!isAssignee && !isReporter) {
        throw new ApiError(403, 'You do not have permission to modify this task');
      }

      // If actor is an assignee but not reporter, only permit status updates
      const allowedKeys = ['status'];
      const attemptedKeys = Object.keys(updateData);
      const unauthorizedKeys = attemptedKeys.filter((k) => !allowedKeys.includes(k));
      if (unauthorizedKeys.length > 0 && !isReporter) {
        throw new ApiError(403, `Assignees can only update task status, not [${unauthorizedKeys.join(', ')}]`);
      }
    } else if (scope === 'department') {
      const project = await Project.findById(task.projectId).select('departmentId').lean();
      const actorEmp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
      if (!actorEmp?.departmentId || String(project?.departmentId) !== String(actorEmp.departmentId)) {
        throw new ApiError(403, 'You can only modify tasks within your department');
      }
    } else if (scope === 'team') {
      const empId = await resolveEmployeeId(user);
      let userTeamIds = [];
      if (empId) {
        const teams = await Team.find({
          $or: [{ leaderId: empId }, { 'members.employeeId': empId }],
          isDeleted: false
        }).select('_id').lean();
        userTeamIds = teams.map((t) => t._id.toString());
      }
      const project = await Project.findById(task.projectId).select('teamId').lean();
      const isAssignee = task.assigneeIds?.some((a) => (a._id || a).toString() === empId?.toString());
      if (!isAssignee && (!project?.teamId || !userTeamIds.includes(project.teamId.toString()))) {
        throw new ApiError(403, 'You can only modify tasks within your team');
      }
    }
  }

  const finalStartDate = updateData.startDate ? new Date(updateData.startDate) : task.startDate;
  const finalDueDate = updateData.dueDate ? new Date(updateData.dueDate) : task.dueDate;
  if (finalStartDate && finalDueDate && finalDueDate < finalStartDate) {
    throw new ApiError(400, 'Due date cannot be earlier than start date');
  }

  if (updateData.taskCode && updateData.taskCode.toUpperCase() !== task.taskCode) {
    const existing = await Task.findOne({
      _id: { $ne: id },
      taskCode: updateData.taskCode.toUpperCase(),
      isDeleted: false
    });
    if (existing) {
      throw new ApiError(409, `Task code "${updateData.taskCode.toUpperCase()}" already in use`);
    }
  }

  // Validate subtask deadlines against parent task due date
  if (finalDueDate && updateData.subtasks) {
    for (const sub of updateData.subtasks) {
      if (sub.dueDate && new Date(sub.dueDate) > finalDueDate) {
        throw new ApiError(400, `Subtask "${sub.title}" deadline cannot exceed parent task deadline`);
      }
    }
  }

  // Validate dependencies for circular loops
  if (updateData.dependencies) {
    const depIds = updateData.dependencies.map((d) => d.taskId || d);
    await validateNoCircularDependency({ taskId: id, dependencyTaskIds: depIds });
  }

  // Predecessor completion guard on status completion
  if (updateData.status === 'completed' && previousStatus !== 'completed') {
    await validatePredecessorsCompleted(task);
  }

  // Handle requiresApproval gate if transitioning to completed
  let routedToReview = false;
  if (updateData.status === 'completed' && task.requiresApproval) {
    if (!task.approvedAt) {
      updateData.status = 'in_review';
      routedToReview = true;
    }
  }

  Object.assign(task, updateData);
  if (updateData.taskCode) task.taskCode = updateData.taskCode.toUpperCase();
  task.progress = computeTaskProgress(task);

  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  const statusChanged = updateData.status && updateData.status !== previousStatus;

  // Dispatch notifications on status change
  if (statusChanged) {
    const populatedProject = await Project.findById(task.projectId).select('name code managerId').lean();
    if (routedToReview) {
      await notifyTaskReviewRequested({ task, project: populatedProject, actorUser: user });
    } else {
      await notifyTaskStatusChanged({
        task,
        previousStatus,
        newStatus: task.status,
        project: populatedProject,
        actorUser: user
      });
    }
  }

  await recordAuditLog({
    actorId: user._id,
    action: statusChanged ? 'STATUS_CHANGE' : 'UPDATE',
    resource: 'Task',
    resourceId: task._id,
    description: statusChanged
      ? `Moved task "${task.title}" (${task.taskCode}) from "${previousStatus}" to "${task.status}"`
      : `Updated task "${task.title}" (${task.taskCode})`,
    ipAddress,
    userAgent
  });

  const targetProjectId = task.projectId?._id || task.projectId;
  await recalculateProjectProgress(targetProjectId);

  broadcastCacheInvalidation(['Tasks', 'Projects', 'ProjectsDashboard', 'Dashboard']);

  return await getTaskById(task._id);
};

// =========================================================================
// 5. TOGGLE SUBTASK COMPLETION
// =========================================================================
export const toggleSubtask = async ({ id, subtaskId, isCompleted, user, ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false });
  if (!task) throw new ApiError(404, 'Task not found');

  const subtask = task.subtasks.id(subtaskId);
  if (!subtask) throw new ApiError(404, 'Subtask not found in checklist');

  const targetState = isCompleted !== undefined ? isCompleted : !subtask.isCompleted;
  subtask.isCompleted = targetState;
  subtask.completedAt = targetState ? new Date() : null;

  if (targetState) {
    subtask.completedBy = await resolveEmployeeId(user);
  } else {
    subtask.completedBy = null;
  }

  const allSubtasksDone = task.subtasks.every((s) => s.isCompleted);
  if (!allSubtasksDone && (task.status === 'completed' || task.status === 'in_review')) {
    task.status = 'in_progress';
  }

  task.progress = computeTaskProgress(task);

  // Auto-transition task if all subtasks complete
  if (allSubtasksDone && task.subtasks.length > 0 && task.status !== 'completed') {
    if (task.requiresApproval) {
      task.status = 'in_review';
    } else {
      task.status = 'completed';
    }
    task.progress = 100;
  }

  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Task',
    resourceId: task._id,
    description: `${targetState ? 'Completed' : 'Reopened'} subtask "${subtask.title}" on task "${task.taskCode}"`,
    ipAddress,
    userAgent
  });

  const targetProjectId = task.projectId?._id || task.projectId;
  await recalculateProjectProgress(targetProjectId);

  broadcastCacheInvalidation({ entity: 'Task' });
  broadcastCacheInvalidation({ entity: 'Project' });

  return await getTaskById(task._id);
};

// =========================================================================
// 6. MANAGE SUBTASKS (REPLACE / BULK UPDATE)
// =========================================================================
export const manageSubtasks = async ({ id, subtasks, user, ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false });
  if (!task) throw new ApiError(404, 'Task not found');

  if (task.dueDate) {
    const parentDue = new Date(task.dueDate);
    for (const sub of subtasks) {
      if (sub.dueDate && new Date(sub.dueDate) > parentDue) {
        throw new ApiError(400, `Subtask "${sub.title}" deadline cannot exceed parent task deadline`);
      }
    }
  }

  task.subtasks = subtasks;
  const allSubtasksDone = task.subtasks.every((s) => s.isCompleted);
  if (!allSubtasksDone && (task.status === 'completed' || task.status === 'in_review')) {
    task.status = 'in_progress';
  }
  task.progress = computeTaskProgress(task);
  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'UPDATE',
    resource: 'Task',
    resourceId: task._id,
    description: `Updated subtask checklist (${subtasks.length} items) for task "${task.taskCode}"`,
    ipAddress,
    userAgent
  });

  const targetProjectId = task.projectId?._id || task.projectId;
  await recalculateProjectProgress(targetProjectId);

  broadcastCacheInvalidation({ entity: 'Task' });
  broadcastCacheInvalidation({ entity: 'Project' });

  return await getTaskById(task._id);
};

// =========================================================================
// 7. SUBMIT TASK FOR REVIEW
// =========================================================================
export const submitTaskForReview = async ({ id, notes, user, ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false }).populate('projectId');
  if (!task) throw new ApiError(404, 'Task not found');

  const previousStatus = task.status;
  task.status = 'in_review';
  task.submittedBy = user._id;
  task.submittedAt = new Date();
  if (notes) task.submissionNotes = notes;
  task.progress = Math.max(90, task.progress);

  if (!task.reviewHistory) task.reviewHistory = [];
  task.reviewHistory.push({
    decision: 'resubmitted',
    reviewerId: user._id,
    notes: notes || 'Submitted for review',
    previousStatus,
    newStatus: 'in_review'
  });

  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'STATUS_CHANGE',
    resource: 'Task',
    resourceId: task._id,
    description: `Submitted task "${task.title}" (${task.taskCode}) for manager review`,
    ipAddress,
    userAgent
  });

  // Notify project manager
  await notifyTaskReviewRequested({
    task,
    project: task.projectId,
    actorUser: user
  });

  broadcastCacheInvalidation(['Tasks', 'Projects', 'ProjectsDashboard', 'Dashboard']);

  return await getTaskById(task._id);
};

// =========================================================================
// 8. DECIDE TASK REVIEW (APPROVE, REQUEST CHANGES, REJECT)
// =========================================================================
export const decideTaskReview = async ({ id, decision, notes, user, ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false }).populate('projectId');
  if (!task) throw new ApiError(404, 'Task not found');

  const previousStatus = task.status;
  // roles arrive populated ({ name }) from authenticate, so a plain includes('Super Admin') never matched
  const isSuperAdmin = isUserSuperAdmin(user) || user?.isSuperAdmin;

  // 1. Self-approval verification
  const actorEmployee = await Employee.findOne({ userId: user._id });
  if (actorEmployee && task.assigneeIds.some((aid) => aid.toString() === actorEmployee._id.toString())) {
    if (decision === 'approve' && !isSuperAdmin) {
      throw new ApiError(403, 'Self-approval is prohibited. Task assignees cannot approve their own submitted work.');
    }
  }

  // 2. Reviewer Authorization Gate (PBAC & Authority Scoping)
  const isProjectManager = task.projectId?.managerId?.toString() === user._id.toString();
  const isDesignatedReviewer = task.reviewerId && (
    task.reviewerId.toString() === user._id.toString() ||
    (actorEmployee && task.reviewerId.toString() === actorEmployee._id.toString())
  );
  const hasTaskManage = user?.permissions?.includes('task.manage') || user?.roles?.some((r) =>
    typeof r === 'string'
      ? ['Super Admin', 'Admin', 'Project Manager', 'HR Manager'].includes(r)
      : ['Super Admin', 'Admin', 'Project Manager', 'HR Manager'].includes(r?.name)
  );

  let isTeamLeader = false;
  if (actorEmployee && task.projectId?.teamId) {
    isTeamLeader = !!(await Team.exists({ _id: task.projectId.teamId, leaderId: actorEmployee._id, isDeleted: false }));
  }

  const isAuthorizedReviewer = isSuperAdmin || hasTaskManage || isProjectManager || isDesignatedReviewer || isTeamLeader;
  if (!isAuthorizedReviewer) {
    throw new ApiError(403, 'You are not authorized to make a review decision on this task');
  }

  // 3. Predecessor completion gate check on approve
  if (decision === 'approve') {
    if (task.dependencies && task.dependencies.length > 0) {
      const finishToStartPredIds = task.dependencies
        .filter((d) => !d.type || d.type === 'FS')
        .map((d) => d.taskId);

      if (finishToStartPredIds.length > 0) {
        const uncompletedPreds = await Task.find({
          _id: { $in: finishToStartPredIds },
          isDeleted: false,
          status: { $ne: 'completed' }
        }).select('taskCode title status');

        if (uncompletedPreds.length > 0) {
          const predList = uncompletedPreds.map((p) => `${p.taskCode} (${p.status})`).join(', ');
          throw new ApiError(
            400,
            `Cannot approve task "${task.title}": Predecessor dependencies must be completed first: ${predList}`
          );
        }
      }
    }

    task.status = 'completed';
    task.approvedBy = user._id;
    task.approvedAt = new Date();
    task.completedAt = new Date();
    task.approvalNotes = notes || 'Approved';
    task.progress = 100;
  } else if (decision === 'changes_requested') {
    task.status = 'in_progress';
    task.approvalNotes = notes || 'Changes requested';
    task.approvedBy = null;
    task.approvedAt = null;
  } else if (decision === 'reject') {
    task.status = 'blocked';
    task.approvalNotes = notes || 'Task rejected';
    task.approvedBy = null;
    task.approvedAt = null;
  }

  if (!task.reviewHistory) task.reviewHistory = [];
  task.reviewHistory.push({
    decision: decision === 'approve' ? 'approved' : decision === 'changes_requested' ? 'changes_requested' : 'rejected',
    reviewerId: user._id,
    notes: notes || '',
    previousStatus,
    newStatus: task.status
  });

  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  await recordAuditLog({
    actorId: user._id,
    action: decision === 'approve' ? 'STATUS_CHANGE' : 'UPDATE',
    resource: 'Task',
    resourceId: task._id,
    description: `${
      decision === 'approve' ? 'Approved' : decision === 'changes_requested' ? 'Requested changes on' : 'Rejected'
    } completion of task "${task.title}" (${task.taskCode})`,
    ipAddress,
    userAgent
  });

  const targetProjectId = task.projectId?._id || task.projectId;
  await recalculateProjectProgress(targetProjectId);

  // Notify assignees and reporter of review decision
  await notifyTaskApprovalDecision({
    task,
    isApproved: decision === 'approve',
    decision,
    actorUser: user,
    notes
  });

  broadcastCacheInvalidation(['Tasks', 'Projects', 'ProjectsDashboard', 'Dashboard']);

  return await getTaskById(task._id);
};

// Legacy compatibility wrapper for approveTask:
export const approveTask = async ({ id, approved, notes, user, ipAddress, userAgent }) => {
  return decideTaskReview({
    id,
    decision: approved ? 'approve' : 'changes_requested',
    notes,
    user,
    ipAddress,
    userAgent
  });
};

// =========================================================================
// 9. DELETE TASK (SOFT-DELETE)
// =========================================================================
export const deleteTask = async ({ id, user, ipAddress, userAgent }) => {
  const task = await Task.findOne({ _id: id, isDeleted: false });
  if (!task) throw new ApiError(404, 'Task not found');

  task.isDeleted = true;
  await task.save();

  if (task.milestoneId) {
    await recalculateMilestoneProgress(task.milestoneId);
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'DELETE',
    resource: 'Task',
    resourceId: task._id,
    description: `Soft-deleted task "${task.title}" (${task.taskCode})`,
    ipAddress,
    userAgent
  });

  const targetProjectId = task.projectId?._id || task.projectId;
  await recalculateProjectProgress(targetProjectId);

  broadcastCacheInvalidation({ entity: 'Task' });
  broadcastCacheInvalidation({ entity: 'Project' });

  return { message: 'Task deleted successfully' };
};

// =========================================================================
// 10. PROCESS RECURRING TASKS
// =========================================================================
export const processRecurringTasks = async ({ user }) => {
  return await generateRecurringTasks({ actorUser: user });
};
