/**
 * @file recurringTask.service.js
 * @description Automated recurring task generation and schedule shifting engine.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Frequencies: daily, weekly, biweekly, monthly.
 * - Invariants:
 *   1. Cloned tasks start in 'todo' status with 0% progress.
 *   2. Subtask checklists are cloned with isCompleted=false.
 *   3. Next run dates are advanced based on interval frequency.
 *   4. Generation halts once recurrence.endDate has elapsed.
 */

import { Task } from '../../models/task.model.js';
import { Project } from '../../models/project.model.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';

/**
 * Calculates milliseconds interval for a given frequency and multiplier.
 */
const calculateIntervalMs = (frequency, interval = 1) => {
  const dayMs = 24 * 60 * 60 * 1000;
  switch (frequency) {
    case 'daily':
      return interval * dayMs;
    case 'weekly':
      return interval * 7 * dayMs;
    case 'biweekly':
      return interval * 14 * dayMs;
    case 'monthly':
      return interval * 30 * dayMs;
    default:
      return 7 * dayMs;
  }
};

/**
 * Scans and generates new task instances for active recurring task templates whose nextRunDate is due.
 */
export const generateRecurringTasks = async ({ actorUser } = {}) => {
  const now = new Date();

  // Find due recurring tasks
  const recurringTemplates = await Task.find({
    isRecurring: true,
    isDeleted: false,
    'recurrence.frequency': { $exists: true, $ne: null },
    'recurrence.nextRunDate': { $lte: now }
  });

  const generatedTasks = [];

  for (const template of recurringTemplates) {
    // If end date has elapsed, deactivate recurring flag
    if (template.recurrence.endDate && new Date(template.recurrence.endDate) < now) {
      template.isRecurring = false;
      await template.save();
      continue;
    }

    const intervalMs = calculateIntervalMs(
      template.recurrence.frequency,
      template.recurrence.interval || 1
    );

    // Compute duration between start and due date
    const origStart = template.startDate ? new Date(template.startDate) : new Date(now);
    const origDue = template.dueDate
      ? new Date(template.dueDate)
      : new Date(origStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const durationMs = Math.max(0, origDue.getTime() - origStart.getTime());

    const newStart = new Date(now);
    const newDue = new Date(newStart.getTime() + durationMs);

    // Generate unique task code
    const project = await Project.findById(template.projectId).select('code');
    const projectPrefix = project?.code ? `${project.code}-` : 'TSK-';
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const newTaskCode = `${projectPrefix}R-${randomSuffix}`;

    // Clone subtasks with reset completion
    const clonedSubtasks = (template.subtasks || []).map((sub) => ({
      title: sub.title,
      isCompleted: false,
      completedAt: null,
      completedBy: null,
      assigneeId: sub.assigneeId,
      dueDate: newDue
    }));

    // Create cloned instance
    const clonedTask = await Task.create({
      title: template.title,
      taskCode: newTaskCode,
      description: template.description,
      projectId: template.projectId,
      milestoneId: template.milestoneId || null,
      assigneeIds: template.assigneeIds || [],
      reporterId: actorUser?._id || template.reporterId,
      priority: template.priority,
      status: 'todo',
      startDate: newStart,
      dueDate: newDue,
      estimatedHours: template.estimatedHours,
      requiresApproval: template.requiresApproval,
      subtasks: clonedSubtasks,
      progress: 0,
      isRecurring: false // Cloned instances are normal actionable tasks
    });

    // Advance template next run date
    const nextRun = new Date(now.getTime() + intervalMs);
    template.recurrence.lastGeneratedAt = now;
    template.recurrence.nextRunDate = nextRun;

    // If next run exceeds end date, turn off
    if (template.recurrence.endDate && nextRun > new Date(template.recurrence.endDate)) {
      template.isRecurring = false;
    }

    await template.save();

    if (actorUser) {
      await recordAuditLog({
        actorId: actorUser._id,
        action: 'CREATE',
        resource: 'Task',
        resourceId: clonedTask._id,
        description: `Generated recurring task "${clonedTask.title}" (${clonedTask.taskCode}) from template (${template.taskCode})`
      });
    }

    generatedTasks.push(clonedTask);
  }

  if (generatedTasks.length > 0) {
    broadcastCacheInvalidation({ entity: 'Task' });
  }

  return generatedTasks;
};
