/**
 * @file MilestoneList.jsx
 * @description Milestone roadmap cards with progress meters, status pills, and management triggers.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, clean progress bars.
 */

import React from 'react';
import {
  Flag,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  Edit,
  Trash2,
  Plus
} from 'lucide-react';
import { useDeleteMilestoneMutation } from '../milestonesApi.js';
import { Can } from '../../../components/common/Can.jsx';
import { toast } from 'sonner';

export const MilestoneList = ({
  milestones = [],
  onEditMilestone,
  onCreateMilestone
}) => {
  const [deleteMilestone] = useDeleteMilestoneMutation();

  const handleDelete = async (milestone) => {
    if (!window.confirm(`Are you sure you want to delete milestone "${milestone.name}" (${milestone.code})?`)) return;
    try {
      await deleteMilestone(milestone._id).unwrap();
      toast.success(`Milestone "${milestone.name}" deleted successfully`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete milestone');
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'achieved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="h-3 w-3" />
            Achieved
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <Clock className="h-3 w-3" />
            In Progress
          </span>
        );
      case 'missed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            <AlertCircle className="h-3 w-3" />
            Missed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">
            <Flag className="h-3 w-3" />
            Pending
          </span>
        );
    }
  };

  if (milestones.length === 0) {
    return (
      <div className="p-12 text-center rounded-2xl border border-dashed border-border bg-card/40">
        <Flag className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
        <h3 className="text-sm font-semibold text-foreground">No milestones established</h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
          Establish critical delivery milestones and target checkpoints to track progress across project tasks.
        </p>
        {onCreateMilestone && (
          <Can I="project.manage">
            <button
              onClick={onCreateMilestone}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition"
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
    <div className="space-y-3">
      {milestones.map((m) => {
        const isMissed =
          m.dueDate &&
          new Date(m.dueDate) < new Date() &&
          m.status !== 'achieved';

        return (
          <div
            key={m._id}
            className="p-4 rounded-xl border border-border bg-card hover:border-emerald-500/30 transition-all space-y-3 shadow-2xs group"
          >
            {/* Top Row: Code, Name, Status, Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded-md bg-muted text-foreground font-mono text-xs font-bold border border-border">
                  {m.code}
                </span>
                <h4 className="text-sm font-bold text-foreground group-hover:text-emerald-500 transition-colors">
                  {m.name}
                </h4>
              </div>

              <div className="flex items-center gap-2">
                {getStatusBadge(isMissed ? 'missed' : m.status)}

                <Can I="project.manage">
                  <div className="flex items-center gap-1 ml-2 border-l border-border pl-2">
                    {onEditMilestone && (
                      <button
                        title="Edit Milestone"
                        onClick={() => onEditMilestone(m)}
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      title="Delete Milestone"
                      onClick={() => handleDelete(m)}
                      className="p-1 rounded-md text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Can>
              </div>
            </div>

            {/* Description */}
            {m.description && (
              <p className="text-xs text-muted-foreground line-clamp-2">
                {m.description}
              </p>
            )}

            {/* Progress Bar & Target Date */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Due: {m.dueDate ? new Date(m.dueDate).toLocaleDateString() : '—'}</span>
                </div>
                <span className="font-semibold text-foreground">
                  {m.progress || 0}% Complete
                </span>
              </div>
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, m.progress || 0))}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default MilestoneList;
