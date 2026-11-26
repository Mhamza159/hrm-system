/**
 * @file TaskCalendarDayModal.jsx
 * @description Dialog modal displaying all tasks scheduled on a selected date.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, backdrop blur.
 */

import React from 'react';
import {
  X,
  Calendar,
  CheckSquare,
  AlertCircle,
  Clock,
  ArrowRight
} from 'lucide-react';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const TaskCalendarDayModal = ({
  isOpen,
  onClose,
  date,
  tasks = [],
  onSelectTask
}) => {
  useModalDismiss(isOpen && Boolean(date), onClose);
  if (!isOpen || !date) return null;

  const formattedDate = new Date(date).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const getPriorityBadge = (priority) => {
    const config = {
      urgent: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
      high: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      medium: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      low: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
    };
    return (
      <span
        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
          config[priority] || config.medium
        }`}
      >
        {priority}
      </span>
    );
  };

  const getStatusBadge = (status) => {
    const config = {
      todo: { label: 'To Do', class: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20' },
      in_progress: { label: 'In Progress', class: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20' },
      in_review: { label: 'In Review', class: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20' },
      completed: { label: 'Completed', class: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' },
      blocked: { label: 'Blocked', class: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20' },
      cancelled: { label: 'Cancelled', class: 'bg-slate-500/10 text-slate-500 border-slate-500/20' }
    };
    const c = config[status] || { label: status, class: 'bg-muted text-muted-foreground' };
    return (
      <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${c.class}`}>
        {c.label}
      </span>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">Scheduled Tasks</h3>
              <p className="text-xs text-muted-foreground">{formattedDate}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content / Task List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {tasks.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <CheckSquare className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-medium">No tasks scheduled for this day</p>
            </div>
          ) : (
            tasks.map((task) => {
              const completedSubtasks = (task.subtasks || []).filter((s) => s.isCompleted).length;
              const totalSubtasks = (task.subtasks || []).length;
              const isOverdue =
                task.dueDate &&
                new Date(task.dueDate) < new Date() &&
                task.status !== 'completed';

              return (
                <div
                  key={task._id}
                  onClick={() => {
                    onClose();
                    onSelectTask(task._id);
                  }}
                  className="p-4 rounded-xl border border-border bg-background hover:border-emerald-500/40 hover:bg-muted/30 transition-all cursor-pointer group space-y-2.5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {task.taskCode}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {getPriorityBadge(task.priority)}
                      {getStatusBadge(task.status)}
                    </div>
                  </div>

                  <h4 className="text-sm font-semibold text-foreground group-hover:text-emerald-500 transition-colors">
                    {task.title}
                  </h4>

                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-foreground">{task.projectId?.name || 'Unassigned'}</span>
                      <span className="text-[11px] font-mono">({task.projectId?.code})</span>
                    </div>
                    {totalSubtasks > 0 && (
                      <span className="text-[11px]">
                        Checklist: {completedSubtasks}/{totalSubtasks} ({task.progress || 0}%)
                      </span>
                    )}
                  </div>

                  {task.dueDate && (
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className={`flex items-center gap-1 ${isOverdue ? 'text-rose-500 font-semibold' : 'text-muted-foreground'}`}>
                        {isOverdue ? <AlertCircle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        Due: {new Date(task.dueDate).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-medium group-hover:translate-x-0.5 transition-transform">
                        View Details <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border/80 px-6 py-3 bg-muted/10 text-xs text-muted-foreground">
          <span>{tasks.length} task{tasks.length === 1 ? '' : 's'} on this date</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-lg border border-border hover:bg-muted transition text-foreground"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default TaskCalendarDayModal;
