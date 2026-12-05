/**
 * @file recurringTask.service.js
 * @description Generates the next instance of each recurring task when it falls due.
 *
 * - Frequencies: daily, weekly, biweekly, monthly (a calendar month, not 30 days).
 * - Next run is counted from the scheduled run, not from when the job happened to fire, so the
 *   schedule does not drift; a job that was down catches up by one instance, not a burst.
 * - Templates whose project is archived, completed, cancelled or deleted (or that are paused)
 *   are skipped. One failing template never stops the others.
 * - Instances get a proper project task code, start in To do with fresh subtasks, update the
 *   project's progress and tell their assignees.
 */

import { Task } from '../../models/task.model.js';
import { Project } from '../../models/project.model.js';
import { Employee } from '../../models/employee.model.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { notify } from '../../services/notify.service.js';

const DAY = 24 * 60 * 60 * 1000;
const CLOSED_PROJECT = ['archived', 'completed', 'cancelled'];

/** The run after `from` for this frequency */
export const nextRunAfter = (from, frequency, interval = 1) => {
  const d = new Date(from);
  const n = Math.max(1, Number(interval) || 1);
  if (frequency === 'monthly') {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    // 31 Jan + 1 month is 28/29 Feb, not 3 March
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, lastDay));
    return d;
  }
  const days = frequency === 'daily' ? 1 : frequency === 'biweekly' ? 14 : 7;
  return new Date(d.getTime() + n * days * DAY);
};

/** Next task code for a project, e.g. PRJ-2026-004-T12 (same scheme as tasks created by hand) */
const nextTaskCode = async (project) => {
  const prefix = `${project.code}-T`;
  let seq = (await Task.countDocuments({ projectId: project._id })) + 1;
  let code = `${prefix}${String(seq).padStart(2, '0')}`;
  while (await Task.exists({ taskCode: code })) {
    seq += 1;
    code = `${prefix}${String(seq).padStart(2, '0')}`;
  }
  return code;
};

/**
 * Creates the due instances of recurring tasks.
 * @returns {Promise<Array>} the tasks created
 */
export const generateRecurringTasks = async ({ actorUser } = {}) => {
  const now = new Date();
  const templates = await Task.find({
    isRecurring: true,
    isDeleted: false,
    'recurrence.paused': { $ne: true },
    'recurrence.frequency': { $exists: true, $ne: null },
    'recurrence.nextRunDate': { $lte: now }
  });

  const generated = [];
  const touchedProjects = new Set();

  for (const template of templates) {
    try {
      if (template.recurrence.endDate && new Date(template.recurrence.endDate) < now) {
        template.isRecurring = false;
        await template.save();
        continue;
      }

      const project = await Project.findOne({ _id: template.projectId, isDeleted: false }).select('code name status');
      if (!project || CLOSED_PROJECT.includes(project.status)) continue;

      const origStart = template.startDate ? new Date(template.startDate) : new Date(now);
      const origDue = template.dueDate ? new Date(template.dueDate) : new Date(origStart.getTime() + 7 * DAY);
      const durationMs = Math.max(0, origDue.getTime() - origStart.getTime());
      const scheduled = new Date(template.recurrence.nextRunDate);
      const newStart = scheduled > now ? scheduled : now;
      const newDue = new Date(newStart.getTime() + durationMs);

      const instance = await Task.create({
        title: template.title,
        taskCode: await nextTaskCode(project),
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
        subtasks: (template.subtasks || []).map((sub) => ({
          title: sub.title,
          isCompleted: false,
          completedAt: null,
          completedBy: null,
          assigneeId: sub.assigneeId,
          dueDate: newDue
        })),
        progress: 0,
        isRecurring: false
      });

      // Advance from the scheduled time until it is in the future (no drift, no backlog burst)
      let next = nextRunAfter(scheduled, template.recurrence.frequency, template.recurrence.interval);
      while (next <= now) next = nextRunAfter(next, template.recurrence.frequency, template.recurrence.interval);
      template.recurrence.lastGeneratedAt = now;
      template.recurrence.nextRunDate = next;
      if (template.recurrence.endDate && next > new Date(template.recurrence.endDate)) template.isRecurring = false;
      await template.save();

      touchedProjects.add(String(template.projectId));
      generated.push(instance);

      const people = await Employee.find({ _id: { $in: instance.assigneeIds } }).select('userId').lean();
      const userIds = people.map((p) => p.userId).filter(Boolean);
      if (userIds.length) {
        notify(userIds, {
          type: 'project',
          module: 'project',
          title: `New recurring task: ${instance.title}`,
          body: `${project.name} · due ${newDue.toISOString().slice(0, 10)}`,
          link: '/projects/tasks'
        }).catch(() => {});
      }

      if (actorUser) {
        await recordAuditLog({
          actorId: actorUser._id,
          action: 'CREATE',
          resource: 'Task',
          resourceId: instance._id,
          description: `Generated recurring task "${instance.title}" (${instance.taskCode}) from template (${template.taskCode})`
        });
      }
    } catch (err) {
      console.error(`[Recurring tasks] Template ${template._id} failed:`, err.message);
    }
  }

  // New open tasks lower the completion share of their projects
  if (touchedProjects.size) {
    const { recalculateProjectProgress } = await import('./project.service.js');
    for (const id of touchedProjects) await recalculateProjectProgress(id).catch(() => {});
  }
  if (generated.length > 0) broadcastCacheInvalidation({ entity: 'Task' });

  return generated;
};
