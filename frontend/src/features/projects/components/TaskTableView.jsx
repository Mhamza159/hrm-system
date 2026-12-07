/**
 * @file TaskTableView.jsx
 * @description Sortable task table. Managers (task.manage) get row selection with bulk status
 * and delete; assignees get an inline status control on their own tasks; review only for
 * canReview(task). Nothing is shown that would end in a 403.
 */

import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCheck, CheckSquare, Edit, Eye, Trash2, X } from 'lucide-react';
import { useProjectAccess, TASK_STATUS } from './projectParts.jsx';
import { btn, cardCls } from '../../../components/common/kit.jsx';
import {
  STATUS_ORDER,
  allowedTargets,
  checklist,
  useMoveTaskStatus,
  PriorityChip,
  StatusChip,
  DueLabel,
  TaskBadges,
  AssigneeStack
} from './tasksParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const SORTERS = {
  title: (t) => String(t.title || '').toLowerCase(),
  priority: (t) => PRIORITY_RANK[t.priority] ?? 9,
  status: (t) => STATUS_ORDER.indexOf(t.status),
  checklist: (t) => {
    const { done, total } = checklist(t);
    return total ? done / total : -1;
  },
  dueDate: (t) => (t.dueDate ? new Date(t.dueDate).getTime() : Infinity)
};

function StatusSelect({ task, access, onMoved }) {
  const move = useMoveTaskStatus();
  const [busy, setBusy] = useState(false);
  const targets = allowedTargets(task, access);
  if (!targets.length) return <StatusChip status={task.status} />;
  return (
    <Select
      value={task.status}
      disabled={busy}
      aria-label={`Status of ${task.title}`}
      onClick={(e) => e.stopPropagation()}
      onChange={async (e) => {
        setBusy(true);
        await move(task, e.target.value);
        setBusy(false);
        onMoved?.();
      }}
      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 disabled:opacity-50 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200"
    >
      {/* keep the current status visible even if this person could not pick it */}
      {[...new Set([task.status, ...targets])].map((s) => (
        <option key={s} value={s}>
          {TASK_STATUS[s]?.label || s}
        </option>
      ))}
    </Select>
  );
}

export const TaskTableView = ({ tasks = [], onSelectTask, onEditTask, onDeleteTask, onApproveTask, onBulkStatus, onBulkDelete }) => {
  const access = useProjectAccess();
  const [sort, setSort] = useState({ field: 'dueDate', asc: true });
  const [selected, setSelected] = useState(() => new Set());
  const [bulkStatus, setBulkStatus] = useState('');

  const selectable = access.canManageTasks && (onBulkStatus || onBulkDelete);
  const sorted = useMemo(() => {
    const key = SORTERS[sort.field];
    return [...tasks].sort((a, b) => {
      const x = key(a);
      const y = key(b);
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.asc ? 1 : -1);
    });
  }, [tasks, sort]);

  // Only rows still on screen count as selected
  const visibleSelected = sorted.filter((t) => selected.has(t._id));
  const allOn = sorted.length > 0 && visibleSelected.length === sorted.length;
  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-14 text-center dark:border-[#1A3125]">
        <CheckSquare className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">No tasks match these filters</p>
        <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">Clear a filter or pick another project to see more.</p>
      </div>
    );
  }

  const Th = ({ field, children, className = '' }) => {
    const on = sort.field === field;
    const Icon = on ? (sort.asc ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <th className={`px-4 py-2.5 ${className}`} aria-sort={on ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => setSort((s) => ({ field, asc: s.field === field ? !s.asc : true }))} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">
          {children}
          <Icon className="h-3 w-3" aria-hidden="true" />
        </button>
      </th>
    );
  };

  const clear = () => {
    setSelected(new Set());
    setBulkStatus('');
  };

  return (
    <div className={`${cardCls} overflow-hidden`}>
      {selectable && visibleSelected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-emerald-50/60 px-4 py-2 dark:border-[#1A3125] dark:bg-[#00C471]/10">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{visibleSelected.length} selected</span>
          {onBulkStatus && (
            <>
              <Select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                aria-label="New status for selected tasks"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200"
              >
                <option value="">Set status…</option>
                {STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS[s].label}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                disabled={!bulkStatus}
                className={btn.quiet + ' h-8'}
                onClick={async () => {
                  await onBulkStatus(visibleSelected, bulkStatus);
                  clear();
                }}
              >
                Move {visibleSelected.length}
              </button>
            </>
          )}
          {onBulkDelete && (
            <button type="button" className={btn.ghost + ' text-rose-600 dark:text-rose-400'} onClick={() => onBulkDelete(visibleSelected, clear)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete {visibleSelected.length}
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={clear} className={btn.ghost}>
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500 dark:border-[#1A3125] dark:bg-[#0E1A14] dark:text-slate-400">
            <tr>
              {selectable && (
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all tasks"
                    checked={allOn}
                    onChange={() => setSelected(allOn ? new Set() : new Set(sorted.map((t) => t._id)))}
                    className="h-4 w-4 rounded accent-[#00C471]"
                  />
                </th>
              )}
              <Th field="title">Task</Th>
              <th className="px-4 py-2.5">Project</th>
              <Th field="priority">Priority</Th>
              <Th field="checklist">Checklist</Th>
              <th className="px-4 py-2.5">Assignees</th>
              <Th field="dueDate">Due</Th>
              <Th field="status">Status</Th>
              <th className="px-4 py-2.5 text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {sorted.map((t) => {
              const { done, total } = checklist(t);
              return (
                <tr key={t._id} onClick={() => onSelectTask(t._id)} className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B] ${selected.has(t._id) ? 'bg-emerald-50/40 dark:bg-[#00C471]/5' : ''}`}>
                  {selectable && (
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${t.title}`} checked={selected.has(t._id)} onChange={() => toggle(t._id)} className="h-4 w-4 rounded accent-[#00C471]" />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="max-w-xs truncate font-medium text-slate-900 dark:text-white">{t.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{t.taskCode}</span>
                      <TaskBadges task={t} />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="max-w-[180px] truncate text-slate-700 dark:text-slate-200">{t.projectId?.name || '—'}</div>
                    <div className="font-mono text-[11px] text-slate-400">{t.projectId?.code}</div>
                  </td>
                  <td className="px-4 py-3">
                    <PriorityChip priority={t.priority} />
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">{total ? `${done}/${total}` : <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-3">
                    <AssigneeStack people={t.assigneeIds || []} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <DueLabel task={t} />
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <StatusSelect task={t} access={access} />
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-0.5">
                      {onApproveTask && access.canReview(t) && (
                        <button type="button" title="Review" aria-label={`Review ${t.title}`} onClick={() => onApproveTask(t)} className="grid h-8 w-8 place-items-center rounded-lg text-violet-600 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10 cursor-pointer">
                          <CheckCheck className="h-4 w-4" />
                        </button>
                      )}
                      <button type="button" title="Open" aria-label={`Open ${t.title}`} onClick={() => onSelectTask(t._id)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-slate-200 cursor-pointer">
                        <Eye className="h-4 w-4" />
                      </button>
                      {onEditTask && access.canEditTask(t) && (
                        <button type="button" title="Edit" aria-label={`Edit ${t.title}`} onClick={() => onEditTask(t)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-slate-200 cursor-pointer">
                          <Edit className="h-4 w-4" />
                        </button>
                      )}
                      {onDeleteTask && access.canManageTasks && (
                        <button type="button" title="Delete" aria-label={`Delete ${t.title}`} onClick={() => onDeleteTask(t)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 cursor-pointer">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default TaskTableView;
