/**
 * @file TaskTableView.jsx
 * @description High-Density Tabular View for Project Tasks.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, responsive rows.
 */

import React, { useState } from 'react';
import {
  CheckSquare,
  AlertCircle,
  Eye,
  Edit,
  Trash2,
  CheckCheck,
  ArrowUpDown
} from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';

export const TaskTableView = ({
  tasks = [],
  onSelectTask,
  onEditTask,
  onDeleteTask,
  onApproveTask
}) => {
  const [sortField, setSortField] = useState('dueDate');
  const [sortAsc, setSortAsc] = useState(true);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const sortedTasks = [...tasks].sort((a, b) => {
    let valA = a[sortField];
    let valB = b[sortField];

    if (sortField === 'dueDate') {
      valA = valA ? new Date(valA).getTime() : Infinity;
      valB = valB ? new Date(valB).getTime() : Infinity;
    } else if (sortField === 'progress') {
      valA = Number(valA || 0);
      valB = Number(valB || 0);
    } else {
      valA = String(valA || '').toLowerCase();
      valB = String(valB || '').toLowerCase();
    }

    if (valA < valB) return sortAsc ? -1 : 1;
    if (valA > valB) return sortAsc ? 1 : -1;
    return 0;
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
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
          config[priority] || config.medium
        }`}
      >
        {priority}
      </span>
    );
  };

  const getStatusBadge = (status) => {
    const config = {
      todo: { label: 'To Do', class: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
      in_progress: { label: 'In Progress', class: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20' },
      in_review: { label: 'In Review', class: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20' },
      completed: { label: 'Completed', class: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' },
      blocked: { label: 'Blocked', class: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20' },
      cancelled: { label: 'Cancelled', class: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400' }
    };
    const c = config[status] || { label: status, class: 'bg-muted text-muted-foreground' };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${c.class}`}>
        {c.label}
      </span>
    );
  };

  if (tasks.length === 0) {
    return (
      <div className="p-12 text-center rounded-xl border border-dashed border-border">
        <CheckSquare className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
        <h3 className="text-sm font-medium text-foreground">No tasks found</h3>
        <p className="text-xs text-muted-foreground mt-1">
          Adjust active filters or create a new task to view records.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
          <tr>
            <th className="px-5 py-3 cursor-pointer hover:text-foreground" onClick={() => toggleSort('taskCode')}>
              <div className="flex items-center gap-1.5">
                <span>Task & Code</span>
                <ArrowUpDown className="h-3 w-3" />
              </div>
            </th>
            <th className="px-5 py-3">Project</th>
            <th className="px-5 py-3 cursor-pointer hover:text-foreground" onClick={() => toggleSort('priority')}>
              <div className="flex items-center gap-1.5">
                <span>Priority</span>
                <ArrowUpDown className="h-3 w-3" />
              </div>
            </th>
            <th className="px-5 py-3 cursor-pointer hover:text-foreground" onClick={() => toggleSort('progress')}>
              <div className="flex items-center gap-1.5">
                <span>Checklist Progress</span>
                <ArrowUpDown className="h-3 w-3" />
              </div>
            </th>
            <th className="px-5 py-3">Assignees</th>
            <th className="px-5 py-3 cursor-pointer hover:text-foreground" onClick={() => toggleSort('dueDate')}>
              <div className="flex items-center gap-1.5">
                <span>Due Date</span>
                <ArrowUpDown className="h-3 w-3" />
              </div>
            </th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sortedTasks.map((t) => {
            const completedSubtasksCount = (t.subtasks || []).filter((s) => s.isCompleted).length;
            const totalSubtasksCount = (t.subtasks || []).length;
            const isOverdue = t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed';

            return (
              <tr
                key={t._id}
                onClick={() => onSelectTask(t._id)}
                className="hover:bg-muted/40 transition-colors cursor-pointer group"
              >
                {/* Title & Code */}
                <td className="px-5 py-3.5">
                  <div className="font-medium text-foreground max-w-xs truncate">{t.title}</div>
                  <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    {t.taskCode}
                  </div>
                </td>

                {/* Project */}
                <td className="px-5 py-3.5">
                  <div className="font-medium text-foreground">{t.projectId?.name || 'Unassigned'}</div>
                  <div className="text-xs text-muted-foreground font-mono">{t.projectId?.code}</div>
                </td>

                {/* Priority */}
                <td className="px-5 py-3.5">{getPriorityBadge(t.priority)}</td>

                {/* Subtask Checklist Progress */}
                <td className="px-5 py-3.5 min-w-[130px]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">{t.progress || 0}%</span>
                      <span className="text-[10px] text-muted-foreground">
                        {totalSubtasksCount > 0 ? `${completedSubtasksCount}/${totalSubtasksCount}` : 'No checklist'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, t.progress || 0))}%` }}
                      />
                    </div>
                  </div>
                </td>

                {/* Assignees */}
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-1">
                    {t.assigneeIds && t.assigneeIds.length > 0 ? (
                      <div className="flex -space-x-1.5 overflow-hidden">
                        {t.assigneeIds.slice(0, 3).map((a) => (
                          <div
                            key={a._id}
                            title={a.name}
                            className="h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-card flex items-center justify-center text-[10px] font-semibold"
                          >
                            {a.name?.charAt(0)}
                          </div>
                        ))}
                        {t.assigneeIds.length > 3 && (
                          <div className="h-6 w-6 rounded-full bg-muted text-muted-foreground border border-card flex items-center justify-center text-[10px] font-semibold">
                            +{t.assigneeIds.length - 3}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Unassigned</span>
                    )}
                  </div>
                </td>

                {/* Due Date */}
                <td className="px-5 py-3.5">
                  {t.dueDate ? (
                    <div
                      className={`text-xs ${
                        isOverdue
                          ? 'text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1'
                          : 'text-foreground'
                      }`}
                    >
                      {isOverdue && <AlertCircle className="h-3.5 w-3.5" />}
                      {new Date(t.dueDate).toLocaleDateString()}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>

                {/* Status */}
                <td className="px-5 py-3.5">{getStatusBadge(t.status)}</td>

                {/* Actions */}
                <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1">
                    <button
                      title="Inspect Task Details"
                      onClick={() => onSelectTask(t._id)}
                      className="p-1 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition"
                    >
                      <Eye className="h-4 w-4" />
                    </button>

                    {t.status === 'in_review' && onApproveTask && (
                      <Can I="task.manage">
                        <button
                          title="Decide Review"
                          onClick={() => onApproveTask(t)}
                          className="p-1 text-amber-600 hover:text-amber-700 rounded-md hover:bg-amber-500/10 transition"
                        >
                          <CheckCheck className="h-4 w-4" />
                        </button>
                      </Can>
                    )}

                    {onEditTask && (
                      <Can I="task.manage">
                        <button
                          title="Edit Task"
                          onClick={() => onEditTask(t)}
                          className="p-1 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                      </Can>
                    )}

                    {onDeleteTask && (
                      <Can I="task.manage">
                        <button
                          title="Delete Task"
                          onClick={() => onDeleteTask(t)}
                          className="p-1 text-muted-foreground hover:text-rose-600 rounded-md hover:bg-rose-500/10 transition"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </Can>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default TaskTableView;
