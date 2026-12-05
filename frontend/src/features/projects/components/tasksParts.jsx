/**
 * @file tasksParts.jsx
 * @description Small pieces shared by the task views (board, table, calendar, timeline):
 * due/overdue labels, checklist progress, priority/status chips, badges, assignee stacks,
 * and the one status-move helper that mirrors the backend (approval routes completion to review).
 */

import React from 'react';
import { AlertCircle, Clock, ListChecks, Repeat, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useUpdateTaskMutation } from '../tasksApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { Chip, TASK_PRIORITY, TASK_STATUS } from './projectParts.jsx';

export const STATUS_ORDER = ['todo', 'in_progress', 'in_review', 'blocked', 'completed', 'cancelled'];
export const STATUS_DOT = {
  todo: 'bg-slate-400',
  in_progress: 'bg-sky-500',
  in_review: 'bg-violet-500',
  blocked: 'bg-rose-500',
  completed: 'bg-[#00C471]',
  cancelled: 'bg-zinc-400'
};

const CLOSED = ['completed', 'cancelled'];
export const isOverdue = (t) => Boolean(t?.dueDate) && !CLOSED.includes(t.status) && new Date(t.dueDate) < new Date();
export const checklist = (t) => {
  const subs = t?.subtasks || [];
  return { done: subs.filter((s) => s.isCompleted).length, total: subs.length };
};
export const shortDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—');

/** Statuses this person may move a task to: cancelling is a management call */
export const allowedTargets = (task, access) => {
  if (!access.canMoveTaskStatus(task)) return [];
  return STATUS_ORDER.filter((s) => s !== 'cancelled' || access.canManageTasks);
};

export const PriorityChip = ({ priority }) => <Chip meta={TASK_PRIORITY[priority] || TASK_PRIORITY.medium} />;
export const StatusChip = ({ status }) => <Chip meta={TASK_STATUS[status] || { label: status, tone: 'slate' }} />;

export function DueLabel({ task, className = '' }) {
  if (!task?.dueDate) return <span className={`text-xs text-slate-400 ${className}`}>No due date</span>;
  const late = isOverdue(task);
  const Icon = late ? AlertCircle : Clock;
  return (
    <span className={`inline-flex items-center gap-1 text-xs tabular-nums ${late ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'} ${className}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {late ? `Overdue · ${shortDate(task.dueDate)}` : shortDate(task.dueDate)}
    </span>
  );
}

export function ChecklistMeter({ task }) {
  const { done, total } = checklist(task);
  if (!total) return null;
  const pct = Math.round((done / total) * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> Checklist
        </span>
        <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
          {done}/{total}
        </span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress">
        <div className="h-full w-full origin-left rounded-full bg-[#00C471] transition-transform" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  );
}

export function TaskBadges({ task }) {
  return (
    <>
      {task.requiresApproval && (
        <span title={task.approvedAt ? 'Approved' : 'Needs sign-off before it counts as done'} className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" /> {task.approvedAt ? 'Approved' : 'Approval'}
        </span>
      )}
      {task.isRecurring && (
        <span title="Recurring task" className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
          <Repeat className="h-3 w-3" aria-hidden="true" /> Recurring
        </span>
      )}
    </>
  );
}

export function AssigneeStack({ people = [], max = 3 }) {
  if (!people.length) return <span className="text-xs italic text-slate-400">Unassigned</span>;
  return (
    <div className="flex -space-x-1.5" title={people.map((p) => p?.name).filter(Boolean).join(', ')}>
      {people.slice(0, max).map((a, i) => (
        <PersonAvatar key={a?._id || i} name={a?.name} src={a?.avatar} size="xs" className="ring-2 ring-white dark:ring-[#111D17]" />
      ))}
      {people.length > max && (
        <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 ring-2 ring-white dark:bg-[#1A3125] dark:text-slate-300 dark:ring-[#111D17]">
          +{people.length - max}
        </span>
      )}
    </div>
  );
}

/**
 * Moves a task's status. Returns the status the backend settled on (completion of an
 * approval task lands in review), or null when it failed (the error is toasted).
 */
export function useMoveTaskStatus() {
  const [updateTask] = useUpdateTaskMutation();
  return async (task, status) => {
    try {
      const res = await updateTask({ id: task._id, status }).unwrap();
      const settled = res?.data?.status || status;
      if (settled !== status) toast.info(`"${task.title}" needs sign-off, so it moved to ${TASK_STATUS[settled]?.label || settled}`);
      else toast.success(`Moved to ${TASK_STATUS[settled]?.label || settled}`);
      return settled;
    } catch (err) {
      toast.error(err?.data?.message || 'Could not change the status. Try again.');
      return null;
    }
  };
}
