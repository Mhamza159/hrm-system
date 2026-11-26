/**
 * @file TaskKanbanView.jsx
 * @description Native HTML5 Drag-and-Drop Agile Kanban Board for Tasks with 
 * flicker-free drop targets, optimistic state feedback, PBAC per-card move guards,
 * and automatic multi-dashboard cache synchronization.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Quick Task 20261126)
 * - Zero Heavy Dependencies: Native HTML5 Drag & Drop with DragCounter ref (eliminates flickering)
 * - Security: Protected status updates via useUpdateTaskMutation; approval gating.
 */

import React, { useState, useRef, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  CheckSquare,
  AlertCircle,
  Clock,
  Lock,
  Plus,
  AlertTriangle,
  Loader2,
  Eye,
  CheckCheck,
  FolderKanban
} from 'lucide-react';
import { useUpdateTaskMutation } from '../tasksApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { toast } from 'sonner';

const COLUMNS = [
  {
    id: 'todo',
    title: 'To Do',
    badgeColor: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
    indicatorColor: 'bg-slate-400'
  },
  {
    id: 'in_progress',
    title: 'In Progress',
    badgeColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
    indicatorColor: 'bg-blue-500'
  },
  {
    id: 'in_review',
    title: 'In Review',
    badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    indicatorColor: 'bg-amber-500'
  },
  {
    id: 'completed',
    title: 'Completed',
    badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    indicatorColor: 'bg-emerald-500'
  }
];

export const TaskKanbanView = ({
  tasks = [],
  onSelectTask,
  onCreateTask
}) => {
  const { can, isSuperAdmin } = usePermission();
  const currentUser = useSelector((state) => state.auth?.user);
  const currentEmpId = currentUser?.employeeId?._id || currentUser?.employeeId;

  const canManageAll = isSuperAdmin || can('task.manage') || can('manage');

  const [updateTask] = useUpdateTaskMutation();
  const [draggingTaskId, setDraggingTaskId] = useState(null);
  const [activeDropCol, setActiveDropCol] = useState(null);
  const [updatingTaskId, setUpdatingTaskId] = useState(null);

  // Drag enter counter per column to prevent dragleave flicker when hovering child elements
  const dragEnterCounters = useRef({
    todo: 0,
    in_progress: 0,
    in_review: 0,
    completed: 0
  });

  // Track if drag has actually occurred to prevent opening task detail modal on drag release
  const wasDraggedRef = useRef(false);

  // Check if current user is authorized to move a specific task
  const canMoveTask = (task) => {
    if (canManageAll) return true;
    if (!currentUser) return false;

    const isAssignee = task.assigneeIds?.some((a) => {
      const aId = a?._id || a;
      return String(aId) === String(currentEmpId);
    });

    const isReporter = String(task.reporterId?._id || task.reporterId) === String(currentUser._id);
    return isAssignee || isReporter;
  };

  const handleDragStart = (e, task) => {
    if (!canMoveTask(task)) {
      e.preventDefault();
      return;
    }

    wasDraggedRef.current = false;
    setDraggingTaskId(String(task._id));
    e.dataTransfer.setData('text/plain', String(task._id));
    e.dataTransfer.effectAllowed = 'move';

    // Set custom drag image opacity
    if (e.target) {
      setTimeout(() => {
        if (e.target) e.target.style.opacity = '0.4';
      }, 0);
    }
  };

  const handleDragEnd = (e) => {
    setDraggingTaskId(null);
    setActiveDropCol(null);
    Object.keys(dragEnterCounters.current).forEach((k) => {
      dragEnterCounters.current[k] = 0;
    });
    if (e.target) {
      e.target.style.opacity = '1';
    }
  };

  const handleDragEnter = (e, colId) => {
    e.preventDefault();
    dragEnterCounters.current[colId] = (dragEnterCounters.current[colId] || 0) + 1;
    setActiveDropCol(colId);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragLeave = (e, colId) => {
    e.preventDefault();
    dragEnterCounters.current[colId] = Math.max(0, (dragEnterCounters.current[colId] || 1) - 1);
    if (dragEnterCounters.current[colId] === 0 && activeDropCol === colId) {
      setActiveDropCol(null);
    }
  };

  const handleDrop = async (e, targetStatus) => {
    e.preventDefault();
    wasDraggedRef.current = true;
    dragEnterCounters.current[targetStatus] = 0;
    setActiveDropCol(null);

    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);

    if (!taskId) return;
    const task = tasks.find((t) => String(t._id) === String(taskId));
    if (!task || task.status === targetStatus) return;

    if (!canMoveTask(task)) {
      toast.error('You do not have permission to move this task');
      return;
    }

    let nextStatus = targetStatus;
    if (task.requiresApproval && targetStatus === 'completed') {
      nextStatus = 'in_review';
      toast.info('Task requires manager sign-off. Routed to "In Review" stage.');
    }

    try {
      setUpdatingTaskId(task._id);
      await updateTask({
        id: task._id,
        status: nextStatus
      }).unwrap();

      toast.success(`Task moved to "${nextStatus.replace('_', ' ')}"`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update task status');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const getPriorityTag = (priority) => {
    switch (priority) {
      case 'urgent':
        return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';
      case 'high':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      case 'medium':
        return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
      default:
        return 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
      {COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.id);
        const isTarget = activeDropCol === col.id;

        return (
          <div
            key={col.id}
            onDragEnter={(e) => handleDragEnter(e, col.id)}
            onDragOver={handleDragOver}
            onDragLeave={(e) => handleDragLeave(e, col.id)}
            onDrop={(e) => handleDrop(e, col.id)}
            className={`rounded-3xl border p-4 flex flex-col min-h-[550px] transition-all duration-200 ${
              isTarget
                ? 'border-emerald-500 ring-2 ring-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10 shadow-lg'
                : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 backdrop-blur-sm'
            }`}
          >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className={`inline-block w-2.5 h-2.5 rounded-full ${col.indicatorColor}`} />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {col.title}
                </h3>
                <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono font-bold">
                  {colTasks.length}
                </span>
              </div>

              {col.id === 'todo' && canManageAll && (
                <button
                  onClick={onCreateTask}
                  className="p-1 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-500/10 transition"
                  title="Add new task"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Cards Feed */}
            <div className="space-y-3 flex-1 overflow-y-auto max-h-[700px] pr-1 no-scrollbar">
              {colTasks.length === 0 ? (
                <div className={`py-16 text-center text-xs border border-dashed rounded-2xl transition-all ${
                  isTarget
                    ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}>
                  {isTarget ? 'Release to drop task here' : 'Drop tasks here'}
                </div>
              ) : (
                colTasks.map((t) => {
                  const subtasksDone = (t.subtasks || []).filter((s) => s.isCompleted).length;
                  const totalSubtasks = (t.subtasks || []).length;
                  const isOverdue =
                    t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed';
                  const isDragging = draggingTaskId === String(t._id);
                  const isUpdating = updatingTaskId === t._id;
                  const userCanMove = canMoveTask(t);

                  return (
                    <div
                      key={t._id}
                      draggable={userCanMove}
                      onDragStart={(e) => handleDragStart(e, t)}
                      onDragEnd={handleDragEnd}
                      onClick={() => {
                        if (!wasDraggedRef.current) {
                          onSelectTask(t._id);
                        }
                        wasDraggedRef.current = false;
                      }}
                      className={`p-4 rounded-2xl border bg-white dark:bg-slate-900 shadow-sm space-y-3 transition-all cursor-pointer group relative ${
                        isDragging ? 'opacity-40 scale-95 border-emerald-500 ring-2 ring-emerald-500/20' : ''
                      } ${
                        userCanMove
                          ? 'hover:border-emerald-500/50 hover:shadow-md active:cursor-grabbing border-slate-200 dark:border-slate-800'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      {/* Updating Overlay Spinner */}
                      {isUpdating && (
                        <div className="absolute inset-0 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xs rounded-2xl flex items-center justify-center z-10">
                          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
                        </div>
                      )}

                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {t.taskCode || 'TASK'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {t.requiresApproval && (
                            <span
                              title="Requires Manager Sign-off for completion"
                              className="text-amber-500 text-[10px] flex items-center"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {!userCanMove && (
                            <span title="View only: You are not assigned to this task" className="text-slate-400">
                              <Lock className="h-3 w-3" />
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border capitalize ${getPriorityTag(t.priority)}`}>
                            {t.priority}
                          </span>
                        </div>
                      </div>

                      {/* Title */}
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        {t.title}
                      </h4>

                      {/* Project Context */}
                      {t.projectId && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                          <FolderKanban className="h-3 w-3 text-emerald-500 shrink-0" />
                          <span className="truncate">{t.projectId.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">({t.projectId.code})</span>
                        </div>
                      )}

                      {/* Subtasks Progress Bar */}
                      {totalSubtasks > 0 && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                            <span className="flex items-center gap-1">
                              <CheckCheck className="h-3 w-3 text-emerald-500" />
                              Checklist
                            </span>
                            <span className="font-bold text-slate-600 dark:text-slate-300">
                              {subtasksDone}/{totalSubtasks}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                              style={{ width: `${Math.min(100, Math.max(0, t.progress || 0))}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Card Footer: Assignees & Due Date */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                        {/* Assignees Avatars */}
                        <div className="flex items-center gap-1">
                          {t.assigneeIds && t.assigneeIds.length > 0 ? (
                            <div className="flex -space-x-1.5 overflow-hidden">
                              {t.assigneeIds.slice(0, 3).map((a) => (
                                <PersonAvatar
                                  key={a._id}
                                  name={a.name}
                                  src={a.avatar}
                                  size="xs"
                                  className="ring-2 ring-white dark:ring-slate-900"
                                />
                              ))}
                              {t.assigneeIds.length > 3 && (
                                <div className="h-6 w-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-2 ring-white dark:ring-slate-900 flex items-center justify-center text-[10px] font-bold">
                                  +{t.assigneeIds.length - 3}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400 italic">Unassigned</span>
                          )}
                        </div>

                        {/* Due Date Indicator */}
                        {t.dueDate && (
                          <div
                            className={`flex items-center gap-1 text-[10px] font-mono font-medium ${
                              isOverdue
                                ? 'text-rose-600 dark:text-rose-400 font-bold'
                                : 'text-slate-400'
                            }`}
                          >
                            {isOverdue ? (
                              <AlertCircle className="h-3 w-3 text-rose-500" />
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
