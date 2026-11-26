/**
 * @file MilestoneList.jsx
 * @description Enterprise Milestone Roadmap view with chronological timeline cards,
 * deliverables checklist, owner chips, and management controls.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-17)
 * - Design: ELVARA Emerald, 1px hairline borders, responsive timeline, tabular numerics.
 */

import React, { useState } from 'react';
import {
  Flag,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  Edit,
  Trash2,
  Plus,
  ChevronDown,
  ChevronUp,
  User,
  ListChecks,
  CheckSquare
} from 'lucide-react';
import { useDeleteMilestoneMutation, useUpdateMilestoneMutation } from '../milestonesApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { toast } from 'sonner';

const formatDate = (d) => {
  if (!d) return '—';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getPriorityBadge = (priority = 'medium') => {
  switch (priority) {
    case 'urgent':
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Urgent</span>;
    case 'high':
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">High</span>;
    case 'low':
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">Low</span>;
    default:
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">Medium</span>;
  }
};

export const MilestoneList = ({
  milestones = [],
  onEditMilestone,
  onCreateMilestone
}) => {
  const [deleteMilestone] = useDeleteMilestoneMutation();
  const [updateMilestone] = useUpdateMilestoneMutation();
  const [expandedDeliverables, setExpandedDeliverables] = useState({});

  const toggleDeliverables = (mid) => {
    setExpandedDeliverables((prev) => ({ ...prev, [mid]: !prev[mid] }));
  };

  const handleDelete = async (milestone) => {
    if (!window.confirm(`Are you sure you want to delete milestone "${milestone.name}" (${milestone.code})?`)) return;
    try {
      await deleteMilestone(milestone._id).unwrap();
      toast.success(`Milestone "${milestone.name}" deleted successfully`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete milestone');
    }
  };

  const handleToggleDeliverable = async (milestone, dIdx) => {
    const updatedDeliverables = (milestone.deliverables || []).map((d, i) =>
      i === dIdx
        ? {
            ...d,
            isCompleted: !d.isCompleted,
            completedAt: !d.isCompleted ? new Date().toISOString() : null
          }
        : d
    );
    try {
      await updateMilestone({
        id: milestone._id,
        deliverables: updatedDeliverables
      }).unwrap();
    } catch {
      toast.error('Failed to update deliverable');
    }
  };

  const handleStatusChange = async (milestone, newStatus) => {
    try {
      await updateMilestone({
        id: milestone._id,
        status: newStatus
      }).unwrap();
      toast.success(`Milestone status updated to ${newStatus}`);
    } catch {
      toast.error('Failed to update status');
    }
  };

  if (milestones.length === 0) {
    return (
      <div className="p-12 text-center rounded-2xl border border-dashed border-[#EAECF0] dark:border-[#1A3125] bg-slate-50/50 dark:bg-[#0A110D]/40">
        <Flag className="h-10 w-10 text-slate-400 mx-auto mb-3 opacity-40" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">No milestones established</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          Establish critical delivery milestones and target checkpoints to track progress across project deliverables.
        </p>
        {onCreateMilestone && (
          <Can I="project.manage">
            <button
              onClick={onCreateMilestone}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#00C471] text-white hover:bg-[#049856] shadow-sm transition"
            >
              <Plus className="h-4 w-4" />
              Create First Milestone
            </button>
          </Can>
        )}
      </div>
    );
  }

  return (
    <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200 dark:before:bg-[#1A3125]">
      {milestones.map((m, idx) => {
        const isAchieved = m.status === 'achieved';
        const isMissed = m.status === 'missed';
        const isInProgress = m.status === 'in_progress';
        const deliverablesList = m.deliverables || [];
        const completedDeliverables = deliverablesList.filter((d) => d.isCompleted).length;
        const isExpanded = Boolean(expandedDeliverables[m._id]);
        const taskStats = m.taskStats || { total: 0, completed: 0 };

        return (
          <div key={m._id} className="relative group">
            {/* Timeline Node Dot */}
            <span
              className={`absolute -left-6 top-5 -translate-x-1/2 w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all ${
                isAchieved
                  ? 'bg-[#00C471] border-white dark:border-[#111D17] ring-4 ring-emerald-500/20'
                  : isMissed
                    ? 'bg-rose-500 border-white dark:border-[#111D17] ring-4 ring-rose-500/20'
                    : isInProgress
                      ? 'bg-blue-500 border-white dark:border-[#111D17] ring-4 ring-blue-500/20'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 ring-2 ring-slate-100 dark:ring-slate-800'
              }`}
            />

            {/* Milestone Card */}
            <div className="p-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17] shadow-sm hover:border-emerald-300 dark:hover:border-emerald-800/80 transition-all space-y-3">
              {/* Header row */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {m.code}
                    </span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {m.name}
                    </h4>
                    {getPriorityBadge(m.priority)}
                  </div>
                  {m.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {m.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  <select
                    value={m.status}
                    onChange={(e) => handleStatusChange(m, e.target.value)}
                    aria-label={`Status for ${m.name}`}
                    className="text-xs font-semibold px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="achieved">Achieved</option>
                    <option value="missed">Missed</option>
                  </select>

                  <Can I="project.manage">
                    <button
                      onClick={() => onEditMilestone(m)}
                      title="Edit Milestone"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white transition"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(m)}
                      title="Delete Milestone"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </Can>
                </div>
              </div>

              {/* Metadata chips row */}
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                {/* Owner */}
                {m.ownerId ? (
                  <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-800">
                    <PersonAvatar name={m.ownerId.name} src={m.ownerId.avatar} size="xs" />
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
                      {m.ownerId.name}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">Unassigned Lead</span>
                )}

                {/* Dates */}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  {m.startDate ? `${formatDate(m.startDate)} → ` : ''}
                  <strong className="text-slate-700 dark:text-slate-200">{formatDate(m.dueDate)}</strong>
                </span>

                {/* Task Rollup */}
                {taskStats.total > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                    {taskStats.completed}/{taskStats.total} tasks completed
                  </span>
                )}

                {/* Deliverables summary */}
                {deliverablesList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleDeliverables(m._id)}
                    className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold ml-auto"
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    {completedDeliverables}/{deliverablesList.length} deliverables
                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                )}
              </div>

              {/* Progress bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Delivery Completion</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                    {m.progress || 0}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isAchieved
                        ? 'bg-[#00C471]'
                        : isMissed
                          ? 'bg-rose-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, m.progress || 0))}%` }}
                  />
                </div>
              </div>

              {/* Expandable Deliverables Checklist */}
              {isExpanded && deliverablesList.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-[#0A110D]/60 border border-slate-200/80 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Deliverables Checklist
                  </p>
                  <div className="space-y-1.5">
                    {deliverablesList.map((deliv, dIdx) => (
                      <label
                        key={dIdx}
                        className="flex items-center gap-2 cursor-pointer text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={deliv.isCompleted}
                          onChange={() => handleToggleDeliverable(m, dIdx)}
                          className="rounded text-[#00C471] focus:ring-emerald-500 w-3.5 h-3.5"
                        />
                        <span className={`truncate ${deliv.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                          {deliv.title}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
