/**
 * @file TaskKanbanView.jsx
 * @description Task board with all six statuses. Native HTML5 drag and drop: a card can only be
 * dropped on a status the person may set (useProjectAccess), the move shows at once, then settles
 * on the status the backend returns (approval tasks land in review) or reverts with the error.
 */

import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, FolderKanban, Loader2, Lock, Plus } from 'lucide-react';
import { useProjectAccess, TASK_STATUS } from './projectParts.jsx';
import { springs } from '../../../lib/motion.js';
import {
  STATUS_ORDER,
  STATUS_DOT,
  allowedTargets,
  isOverdue,
  useMoveTaskStatus,
  PriorityChip,
  DueLabel,
  ChecklistMeter,
  TaskBadges,
  AssigneeStack
} from './tasksParts.jsx';

export const TaskKanbanView = ({ tasks = [], onSelectTask, onCreateTask }) => {
  const access = useProjectAccess();
  const reduce = useReducedMotion();
  const moveStatus = useMoveTaskStatus();

  // taskId -> { status, base }: the status shown while a move settles. It applies only while the
  // server still reports `base`, so fresh data replaces it without any reset effect.
  const [overrides, setOverrides] = useState({});
  const [dragging, setDragging] = useState(null); // { id, targets }
  const [overCol, setOverCol] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const draggedRef = useRef(false);

  const statusOf = (t) => (overrides[t._id]?.base === t.status ? overrides[t._id].status : t.status);

  const onDragStart = (e, task) => {
    const targets = allowedTargets(task, access).filter((s) => s !== statusOf(task));
    if (!targets.length) return e.preventDefault();
    draggedRef.current = true;
    e.dataTransfer.setData('text/plain', String(task._id));
    e.dataTransfer.effectAllowed = 'move';
    setDragging({ id: String(task._id), targets });
  };
  const onDragEnd = () => {
    setDragging(null);
    setOverCol(null);
    // let the click that follows a drag be ignored
    setTimeout(() => (draggedRef.current = false), 0);
  };

  const onDrop = async (e, target) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragging?.id;
    setDragging(null);
    setOverCol(null);
    const task = tasks.find((t) => String(t._id) === String(id));
    if (!task || statusOf(task) === target || !allowedTargets(task, access).includes(target)) return;

    const base = task.status;
    setOverrides((o) => ({ ...o, [task._id]: { status: target, base } }));
    setBusyId(task._id);
    const settled = await moveStatus({ ...task, status: statusOf(task) }, target);
    setBusyId(null);
    setOverrides((o) => {
      const next = { ...o };
      if (settled) next[task._id] = { status: settled, base };
      else delete next[task._id]; // revert
      return next;
    });
  };

  return (
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
      {STATUS_ORDER.map((col) => {
        const colTasks = tasks.filter((t) => statusOf(t) === col);
        const meta = TASK_STATUS[col];
        const accepts = dragging?.targets.includes(col);
        const collapsed = col === 'cancelled' && !showCancelled;

        const dropProps = accepts
          ? {
              onDragOver: (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overCol !== col) setOverCol(col);
              },
              onDragLeave: (e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(null);
              },
              onDrop: (e) => onDrop(e, col)
            }
          : {};

        if (collapsed) {
          return (
            <button
              key={col}
              type="button"
              {...dropProps}
              onClick={() => setShowCancelled(true)}
              aria-label={`Show ${meta.label.toLowerCase()} tasks (${colTasks.length})`}
              className={`flex w-11 shrink-0 flex-col items-center gap-2 rounded-xl border py-3 transition-colors cursor-pointer ${
                overCol === col
                  ? 'border-[#00C471] bg-emerald-50 dark:bg-[#00C471]/10'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 dark:border-[#1A3125] dark:bg-[#0E1A14] dark:hover:bg-[#13221B]'
              } ${dragging && !accepts ? 'opacity-40' : ''}`}
            >
              <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">{colTasks.length}</span>
              <span className="text-xs font-semibold text-slate-500 [writing-mode:vertical-rl] dark:text-slate-400">{meta.label}</span>
            </button>
          );
        }

        return (
          <section
            key={col}
            aria-label={`${meta.label}, ${colTasks.length} tasks`}
            {...dropProps}
            className={`flex w-[272px] shrink-0 flex-col rounded-xl border transition-colors ${
              overCol === col
                ? 'border-[#00C471] bg-emerald-50/70 dark:bg-[#00C471]/10'
                : 'border-slate-200 bg-slate-50/70 dark:border-[#1A3125] dark:bg-[#0E1A14]'
            } ${dragging && !accepts && !colTasks.some((t) => String(t._id) === dragging.id) ? 'opacity-50' : ''}`}
          >
            <header className="flex items-center gap-2 px-3 pb-2 pt-3">
              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[col]}`} aria-hidden="true" />
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">{meta.label}</h3>
              <span className="rounded-full bg-white px-1.5 text-[11px] font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200 dark:bg-[#111D17] dark:text-slate-400 dark:ring-[#1A3125]">
                {colTasks.length}
              </span>
              <span className="flex-1" />
              {col === 'todo' && access.canManageTasks && onCreateTask && (
                <button type="button" onClick={onCreateTask} aria-label="New task" className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-[#00C471] dark:hover:bg-[#13221B] cursor-pointer">
                  <Plus className="h-4 w-4" />
                </button>
              )}
              {col === 'cancelled' && (
                <button type="button" onClick={() => setShowCancelled(false)} aria-label="Collapse cancelled" className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-[#13221B] cursor-pointer">
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
            </header>

            <div className="flex min-h-[420px] flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 max-h-[68vh]">
              {colTasks.length === 0 ? (
                <div className={`mt-1 rounded-lg border border-dashed px-3 py-10 text-center text-xs ${overCol === col ? 'border-[#00C471] text-emerald-700 dark:text-emerald-300' : 'border-slate-200 text-slate-400 dark:border-[#1A3125]'}`}>
                  {accepts ? 'Drop here' : 'No tasks'}
                </div>
              ) : (
                colTasks.map((t) => {
                  const movable = allowedTargets(t, access).length > 0;
                  const late = isOverdue(t);
                  return (
                    <motion.div key={t._id} layout={reduce ? false : 'position'} transition={springs.snappy}>
                      <div
                        draggable={movable && busyId !== t._id}
                        onDragStart={(e) => onDragStart(e, t)}
                        onDragEnd={onDragEnd}
                        onClick={() => !draggedRef.current && onSelectTask(t._id)}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelectTask(t._id))}
                        role="button"
                        tabIndex={0}
                        className={`relative space-y-2.5 rounded-lg border bg-white p-3 text-left shadow-xs transition-colors dark:bg-[#111D17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 ${
                          late ? 'border-rose-200 dark:border-rose-500/30' : 'border-slate-200 dark:border-[#1A3125]'
                        } ${dragging?.id === String(t._id) ? 'opacity-40' : ''} ${movable ? 'cursor-grab active:cursor-grabbing hover:border-slate-300 dark:hover:border-[#24402F]' : 'cursor-pointer'}`}
                      >
                        {busyId === t._id && (
                          <div className="absolute inset-0 z-10 grid place-items-center rounded-lg bg-white/70 dark:bg-[#111D17]/70">
                            <Loader2 className="h-4 w-4 animate-spin text-[#00C471]" aria-label="Saving" />
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">{t.taskCode}</span>
                          <span className="flex-1" />
                          {!movable && <Lock className="h-3 w-3 text-slate-300 dark:text-slate-600" aria-label="View only" />}
                          <PriorityChip priority={t.priority} />
                        </div>
                        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 dark:text-white">{t.title}</p>
                        {t.projectId?.name && (
                          <p className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            <FolderKanban className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{t.projectId.name}</span>
                          </p>
                        )}
                        {(t.requiresApproval || t.isRecurring) && (
                          <div className="flex flex-wrap gap-1">
                            <TaskBadges task={t} />
                          </div>
                        )}
                        <ChecklistMeter task={t} />
                        <div className="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#1A3125]">
                          <AssigneeStack people={t.assigneeIds || []} />
                          <DueLabel task={t} />
                        </div>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};

export default TaskKanbanView;
