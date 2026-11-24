/**
 * @file TaskKanbanView.jsx
 * @description Native Drag-and-Drop Agile Kanban Board for Tasks.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Zero Dependencies: Native HTML5 Drag & Drop (Ponytail ladder)
 * - Security: Protected status updates via useUpdateTaskMutation; approval gating.
 */

import React, { useState } from 'react';
import {
  CheckSquare,
  AlertCircle,
  Clock,
  Lock,
  Plus,
  AlertTriangle
} from 'lucide-react';
import { useUpdateTaskMutation } from '../tasksApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { toast } from 'sonner';

export const TaskKanbanView = ({
  tasks = [],
  onSelectTask,
  onCreateTask
}) => {
  const { can } = usePermission();
  const canManage = can('task.manage') || can('manage');
  const [updateTask] = useUpdateTaskMutation();
  const [draggingTaskId, setDraggingTaskId] = useState(null);
  const [activeDropCol, setActiveDropCol] = useState(null);

  const columns = [
    {
      id: 'todo',
      title: 'To Do',
      color: 'border-slate-500/20 bg-slate-500/5 text-slate-700 dark:text-slate-300'
    },
    {
      id: 'in_progress',
      title: 'In Progress',
      color: 'border-blue-500/20 bg-blue-500/5 text-blue-600 dark:text-blue-400'
    },
    {
      id: 'in_review',
      title: 'In Review',
      color: 'border-purple-500/20 bg-purple-500/5 text-purple-600 dark:text-purple-400'
    },
    {
      id: 'completed',
      title: 'Completed',
      color: 'border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400'
    }
  ];

  const handleDragStart = (e, task) => {
    if (!canManage) return;
    setDraggingTaskId(task._id);
    e.dataTransfer.setData('text/plain', task._id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, colId) => {
    if (!canManage) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (activeDropCol !== colId) {
      setActiveDropCol(colId);
    }
  };

  const handleDragLeave = (e, colId) => {
    if (activeDropCol === colId) {
      setActiveDropCol(null);
    }
  };

  const handleDrop = async (e, targetStatus) => {
    if (!canManage) return;
    e.preventDefault();
    setActiveDropCol(null);
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);

    if (!taskId) return;
    const task = tasks.find((t) => String(t._id) === String(taskId));
    if (!task || task.status === targetStatus) return;

    let nextStatus = targetStatus;
    if (task.requiresApproval && targetStatus === 'completed') {
      nextStatus = 'in_review';
      toast.info('Task requires manager sign-off. Routed to "In Review" stage.');
    }

    try {
      await updateTask({
        id: task._id,
        status: nextStatus
      }).unwrap();
      toast.success(`Task status updated to "${nextStatus.replace('_', ' ')}"`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update task status');
    }
  };

  const getPriorityTag = (priority) => {
    const config = {
      urgent: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
      high: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      medium: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      low: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
    };
    return (
      <span
        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${
          config[priority] || config.medium
        }`}
      >
        {priority}
      </span>
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
      {columns.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.id);
        const isTarget = activeDropCol === col.id;

        return (
          <div
            key={col.id}
            onDragOver={(e) => handleDragOver(e, col.id)}
            onDragLeave={(e) => handleDragLeave(e, col.id)}
            onDrop={(e) => handleDrop(e, col.id)}
            className={`rounded-2xl border bg-card/50 p-3.5 flex flex-col min-h-[500px] transition-all duration-200 ${
              isTarget
                ? 'border-emerald-500/60 ring-2 ring-emerald-500/20 bg-card/90'
                : 'border-border/80'
            }`}
          >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block w-2.5 h-2.5 rounded-full ${
                    col.id === 'completed'
                      ? 'bg-emerald-500'
                      : col.id === 'in_progress'
                      ? 'bg-blue-500'
                      : col.id === 'in_review'
                      ? 'bg-purple-500'
                      : 'bg-slate-400'
                  }`}
                />
                <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                  {col.title}
                </h3>
                <span className="px-2 py-0.5 text-[11px] rounded-full bg-muted text-muted-foreground font-mono">
                  {colTasks.length}
                </span>
              </div>

              {!canManage && (
                <span title="View-only mode (Requires task.manage)" className="text-muted-foreground">
                  <Lock className="h-3.5 w-3.5" />
                </span>
              )}
            </div>

            {/* Cards Feed */}
            <div className="space-y-3 flex-1 overflow-y-auto max-h-[680px] pr-1">
              {colTasks.length === 0 ? (
                <div className="py-12 text-center text-[11px] text-muted-foreground/60 border border-dashed border-border/60 rounded-xl">
                  Drop tasks here
                </div>
              ) : (
                colTasks.map((t) => {
                  const subtasksDone = (t.subtasks || []).filter((s) => s.isCompleted).length;
                  const totalSubtasks = (t.subtasks || []).length;
                  const isOverdue =
                    t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed';
                  const isDragging = draggingTaskId === t._id;

                  return (
                    <div
                      key={t._id}
                      draggable={canManage}
                      onDragStart={(e) => handleDragStart(e, t)}
                      onClick={() => onSelectTask(t._id)}
                      className={`p-3.5 rounded-xl border bg-card hover:bg-card/90 border-border hover:border-border/90 shadow-xs space-y-2.5 transition-all cursor-pointer group ${
                        isDragging ? 'opacity-40 scale-95 border-emerald-500' : ''
                      } ${canManage ? 'active:cursor-grabbing' : ''}`}
                    >
                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-foreground">
                          {t.taskCode}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {t.requiresApproval && (
                            <span
                              title="Requires Manager Sign-off"
                              className="text-amber-500 text-[10px] flex items-center"
                            >
                              <AlertTriangle className="h-3 w-3" />
                            </span>
                          )}
                          {getPriorityTag(t.priority)}
                        </div>
                      </div>

                      {/* Title */}
                      <h4 className="text-xs font-semibold text-foreground line-clamp-2 group-hover:text-emerald-500 transition-colors">
                        {t.title}
                      </h4>

                      {/* Project Name */}
                      <div className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                        <span className="font-mono text-[10px]">({t.projectId?.code})</span>
                        <span className="truncate">{t.projectId?.name}</span>
                      </div>

                      {/* Checklist Progress Miniature Bar */}
                      {totalSubtasks > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
                            <span>Checklist</span>
                            <span>
                              {subtasksDone}/{totalSubtasks}
                            </span>
                          </div>
                          <div className="h-1 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all"
                              style={{ width: `${Math.min(100, Math.max(0, t.progress || 0))}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Card Footer */}
                      <div className="flex items-center justify-between pt-2 border-t border-border/50 text-[11px]">
                        {/* Assignees */}
                        <div className="flex items-center gap-1">
                          {t.assigneeIds && t.assigneeIds.length > 0 ? (
                            <div className="flex -space-x-1.5 overflow-hidden">
                              {t.assigneeIds.slice(0, 3).map((a) => (
                                <div
                                  key={a._id}
                                  title={a.name}
                                  className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-card flex items-center justify-center text-[9px] font-bold"
                                >
                                  {a.name?.charAt(0)}
                                </div>
                              ))}
                              {t.assigneeIds.length > 3 && (
                                <div className="h-5 w-5 rounded-full bg-muted text-muted-foreground border border-card flex items-center justify-center text-[9px] font-bold">
                                  +{t.assigneeIds.length - 3}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-muted-foreground italic">Unassigned</span>
                          )}
                        </div>

                        {/* Due Date */}
                        {t.dueDate && (
                          <div
                            className={`flex items-center gap-1 text-[10px] font-mono ${
                              isOverdue
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {isOverdue ? (
                              <AlertCircle className="h-3 w-3" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            <span>{new Date(t.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TaskKanbanView;
