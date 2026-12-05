/**
 * @file projectNotification.service.js
 * @description Standardized In-App & Multi-Channel Notification Dispatcher for Projects, Tasks, and Squads.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Projects & Teams (Plan 42-07)
 * - Single Notification Pipeline: Wraps canonical `notify(userIds, payload)` from `services/notify.service.js`.
 * - Real-Time Broadcasts: Coordinates Socket.io real-time notifications (`notification:new`) and room updates.
 */

import { notify } from '../../services/notify.service.js';
import { Employee } from '../../models/employee.model.js';
import { Task } from '../../models/task.model.js';
import { emitToProject } from '../../services/socket.service.js';

/**
 * Resolves User ObjectIds corresponding to an array of Employee ObjectIds.
 */
const resolveUserIdsFromEmployees = async (employeeIds = []) => {
  if (!employeeIds || employeeIds.length === 0) return [];
  const employees = await Employee.find({
    _id: { $in: employeeIds },
    isDeleted: false
  }).select('userId');

  return employees
    .map((e) => e.userId)
    .filter((uid) => uid !== null && uid !== undefined);
};

/**
 * 1. Notify team members allocated to a project charter.
 */
export const notifyProjectMembersAssigned = async ({ project, memberEmployeeIds = [], actorUser }) => {
  const userIds = await resolveUserIdsFromEmployees(memberEmployeeIds);
  const actorIdStr = String(actorUser?._id || '');

  for (const uid of userIds) {
    if (String(uid) !== actorIdStr) {
      notify({
        userId: uid,
        type: 'project',
        title: `Project Allocation: ${project.name}`,
        message: `You have been allocated to project "${project.name}" (${project.code}).`,
        link: '/projects',
        metadata: { projectId: project._id },
        priority: 'normal'
      }).catch(() => {});
    }
  }

  emitToProject(project._id, 'project:members_assigned', {
    projectId: project._id,
    projectCode: project.code,
    memberCount: memberEmployeeIds.length
  });
};

/**
 * 2. Notify employees assigned to a project task.
 */
export const notifyTaskAssigned = async ({ task, project, assigneeEmployeeIds = [], actorUser }) => {
  const userIds = await resolveUserIdsFromEmployees(assigneeEmployeeIds);
  const actorIdStr = String(actorUser?._id || '');

  for (const uid of userIds) {
    if (String(uid) !== actorIdStr) {
      notify({
        userId: uid,
        type: 'project',
        title: `Task Assigned: ${task.title}`,
        message: `You were assigned to task "${task.title}" (${task.taskCode}) on project "${project?.name || 'Project'}".`,
        link: '/projects/tasks',
        metadata: { taskId: task._id, projectId: task.projectId },
        priority: 'high'
      }).catch(() => {});
    }
  }

  emitToProject(task.projectId, 'task:assigned', {
    taskId: task._id,
    taskCode: task.taskCode,
    assigneeIds: assigneeEmployeeIds
  });
};

/**
 * 3. Notify project manager when a task is submitted for review.
 */
export const notifyTaskReviewRequested = async ({ task, project, actorUser }) => {
  const managerUserId = project?.managerId?._id || project?.managerId;
  const actorIdStr = String(actorUser?._id || '');

  if (managerUserId && String(managerUserId) !== actorIdStr) {
    notify({
      userId: managerUserId,
      type: 'project',
      title: `Task Review Requested: ${task.title}`,
      message: `${actorUser?.name || 'A team member'} submitted task "${task.title}" (${task.taskCode}) for manager sign-off.`,
      link: '/projects/tasks',
      metadata: { taskId: task._id, projectId: task.projectId },
      priority: 'high'
    }).catch(() => {});
  }

  emitToProject(task.projectId, 'task:review_requested', {
    taskId: task._id,
    taskCode: task.taskCode,
    submittedBy: actorUser?._id
  });
};

/**
 * 4. Notify assignees and reporter of manager approval decision.
 */
export const notifyTaskApprovalDecision = async ({ task, isApproved, decision, actorUser, notes }) => {
  const assigneeUserIds = await resolveUserIdsFromEmployees(task.assigneeIds || []);
  const recipientUserIds = new Set(assigneeUserIds.map((u) => String(u)));

  if (task.reporterId) {
    recipientUserIds.add(String(task.reporterId._id || task.reporterId));
  }

  const actorIdStr = String(actorUser?._id || '');
  recipientUserIds.delete(actorIdStr);

  const title =
    decision === 'reject'
      ? `Task Rejected: ${task.title}`
      : isApproved
      ? `Task Approved: ${task.title}`
      : `Changes Requested: ${task.title}`;

  const message =
    decision === 'reject'
      ? `Task "${task.title}" (${task.taskCode}) was rejected: ${notes || 'Reason provided in review.'}`
      : isApproved
      ? `Task "${task.title}" (${task.taskCode}) was approved and marked complete.`
      : `Changes were requested on task "${task.title}" (${task.taskCode}): ${notes || 'Please review required updates.'}`;

  for (const uid of recipientUserIds) {
    notify({
      userId: uid,
      type: 'project',
      title,
      message,
      link: '/projects/tasks',
      metadata: {
        taskId: task._id,
        projectId: task.projectId?._id || task.projectId,
        action: 'task_review_decision',
        decision: decision || (isApproved ? 'approved' : 'changes_requested'),
        isApproved
      },
      priority: isApproved ? 'normal' : 'high'
    }).catch(() => {});
  }

  emitToProject(task.projectId?._id || task.projectId, 'task:approval_decision', {
    taskId: task._id,
    taskCode: task.taskCode,
    isApproved: Boolean(isApproved),
    decision: decision || (isApproved ? 'approved' : 'changes_requested'),
    notes,
    decidedBy: actorUser?._id
  });
};

/**
 * 5. Scans and alerts assignees of tasks with approaching due dates (<= 24 hours).
 */
export const notifyUpcomingDeadlines = async () => {
  const now = new Date();
  const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const upcomingTasks = await Task.find({
    isDeleted: false,
    status: { $nin: ['completed', 'cancelled'] },
    dueDate: { $gte: now, $lte: next24h },
    assigneeIds: { $exists: true, $not: { $size: 0 } }
  }).populate('projectId', 'name');

  let alertCount = 0;
  for (const task of upcomingTasks) {
    // Claim the reminder atomically: the hourly run (or a second server) never repeats it
    const claimed = await Task.updateOne(
      { _id: task._id, deadlineAlertedFor: { $ne: task.dueDate } },
      { $set: { deadlineAlertedFor: task.dueDate } }
    );
    if (!claimed.modifiedCount) continue;
    const userIds = await resolveUserIdsFromEmployees(task.assigneeIds);
    for (const uid of userIds) {
      // Awaited (cron job, not a request path) so alertCount reflects alerts actually delivered
      const res = await notify({
        userId: uid,
        type: 'project',
        title: `Upcoming Deadline: ${task.title}`,
        message: `Task "${task.title}" (${task.taskCode}) is due in less than 24 hours.`,
        link: '/projects/tasks',
        metadata: { taskId: task._id, projectId: task.projectId?._id, dueDate: task.dueDate },
        priority: 'urgent'
      }).catch(() => null);
      if (res?.success) alertCount++;
    }
  }

  return { taskCount: upcomingTasks.length, alertCount };
};

/**
 * Milestones whose due date has passed without being achieved become 'missed'.
 * Achieving one later still works (status is editable), so this only records the slip.
 */
export const markMissedMilestones = async () => {
  const { Milestone } = await import('../../models/milestone.model.js');
  const res = await Milestone.updateMany(
    { isDeleted: { $ne: true }, status: { $in: ['pending', 'in_progress'] }, dueDate: { $lt: new Date() } },
    { $set: { status: 'missed' } }
  );
  return { missedCount: res.modifiedCount || 0 };
};

/**
 * 6. Notify assignees, reporter, and project manager when a task status changes.
 */
export const notifyTaskStatusChanged = async ({ task, previousStatus, newStatus, project, actorUser }) => {
  if (previousStatus === newStatus) return;

  const assigneeUserIds = await resolveUserIdsFromEmployees(task.assigneeIds || []);
  const recipientUserIds = new Set(assigneeUserIds.map((u) => String(u)));

  if (task.reporterId) {
    recipientUserIds.add(String(task.reporterId._id || task.reporterId));
  }

  const managerUserId = project?.managerId?._id || project?.managerId;
  if (managerUserId) {
    recipientUserIds.add(String(managerUserId));
  }

  // Exclude the actor who moved the card
  const actorIdStr = String(actorUser?._id || '');
  recipientUserIds.delete(actorIdStr);

  const prevLabel = previousStatus ? previousStatus.replace('_', ' ') : 'initial';
  const newLabel = newStatus ? newStatus.replace('_', ' ') : 'updated';
  const title = `Task Status Changed: ${task.title}`;
  const message = `${actorUser?.name || 'A team member'} moved task "${task.title}" (${task.taskCode}) from "${prevLabel}" to "${newLabel}".`;

  for (const uid of recipientUserIds) {
    notify({
      userId: uid,
      type: 'project',
      title,
      message,
      link: '/projects/tasks',
      metadata: {
        taskId: task._id,
        projectId: task.projectId,
        previousStatus,
        newStatus
      },
      priority: newStatus === 'completed' || newStatus === 'in_review' ? 'high' : 'normal'
    }).catch(() => {});
  }

  emitToProject(task.projectId, 'task:status_changed', {
    taskId: task._id,
    taskCode: task.taskCode,
    previousStatus,
    newStatus,
    updatedBy: actorUser?._id
  });
};

