/**
 * @file ActivityTimeline.jsx
 * @description Enterprise Activity & Audit Timeline Feed.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-07)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, subtle backdrops.
 */

import React, { useState } from 'react';
import {
  History,
  Activity,
  User,
  PlusCircle,
  Edit3,
  Trash2,
  CheckCircle,
  FileText,
  Clock,
  ChevronDown,
  ChevronUp,
  Loader2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import {
  useGetProjectActivitiesQuery,
  useGetTaskActivitiesQuery,
  useGetTeamActivitiesQuery
} from '../activityApi.js';

export const ActivityTimeline = ({
  targetType = 'task', // 'project' | 'task' | 'team'
  targetId,
  title = 'Activity & Audit Trail'
}) => {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [expandedDiffs, setExpandedDiffs] = useState({});

  const projectQuery = useGetProjectActivitiesQuery(
    { id: targetId, page, limit: 20, action: actionFilter || undefined },
    { skip: targetType !== 'project' || !targetId }
  );
  const taskQuery = useGetTaskActivitiesQuery(
    { id: targetId, page, limit: 20, action: actionFilter || undefined },
    { skip: targetType !== 'task' || !targetId }
  );
  const teamQuery = useGetTeamActivitiesQuery(
    { id: targetId, page, limit: 20, action: actionFilter || undefined },
    { skip: targetType !== 'team' || !targetId }
  );

  const activeQuery =
    targetType === 'project'
      ? projectQuery
      : targetType === 'team'
      ? teamQuery
      : taskQuery;

  const { data: response, isLoading, isFetching } = activeQuery;
  const activities = response?.data?.data || [];
  const meta = response?.data?.meta || { total: 0, pages: 1, page: 1 };

  const toggleDiff = (id) => {
    setExpandedDiffs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const formatTimestamp = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getActionBadge = (action = '') => {
    const act = action.toUpperCase();
    if (act.includes('CREATE')) {
      return {
        icon: PlusCircle,
        label: 'Created',
        className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      };
    }
    if (act.includes('UPDATE')) {
      return {
        icon: Edit3,
        label: 'Updated',
        className: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
      };
    }
    if (act.includes('DELETE')) {
      return {
        icon: Trash2,
        label: 'Deleted',
        className: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
      };
    }
    if (act.includes('APPROVE') || act.includes('COMPLETE')) {
      return {
        icon: CheckCircle,
        label: 'Approved',
        className: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      };
    }
    return {
      icon: Activity,
      label: act,
      className: 'bg-muted text-muted-foreground border-border'
    };
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-500" />
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-muted text-muted-foreground font-mono">
            {meta.total || 0}
          </span>
        </div>

        {/* Action filter */}
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs bg-background border border-input rounded-md px-2 py-1 text-foreground focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
        >
          <option value="">All Actions</option>
          <option value="CREATE">Created</option>
          <option value="UPDATE">Updated</option>
          <option value="DELETE">Deleted</option>
        </select>
      </div>

      {/* Content Feed */}
      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
          <span>Loading activity history...</span>
        </div>
      ) : activities.length === 0 ? (
        <div className="py-10 text-center rounded-xl border border-dashed border-border bg-card/40 p-6">
          <FileText className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-xs text-muted-foreground">
            No activity recorded for this {targetType} yet.
          </p>
        </div>
      ) : (
        <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-[1px] before:bg-border">
          {activities.map((item) => {
            const badge = getActionBadge(item.action);
            const Icon = badge.icon;
            const actor = item.actorId;
            const actorName = actor?.name || item.actorEmail || 'System';
            const actorInitials = actorName
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();

            const hasDetails =
              item.details &&
              (item.details.before ||
                item.details.after ||
                Object.keys(item.details).some(
                  (k) => !['projectId', 'taskId', 'teamId', 'targetId'].includes(k)
                ));
            const isExpanded = Boolean(expandedDiffs[item._id]);

            return (
              <div key={item._id} className="relative group">
                {/* Node icon on timeline rail */}
                <div className="absolute -left-6 top-1.5 flex items-center justify-center w-5 h-5 rounded-full bg-background border border-border shadow-xs text-foreground group-hover:border-emerald-500 transition">
                  <Icon className="h-2.5 w-2.5 text-muted-foreground group-hover:text-emerald-500 transition" />
                </div>

                {/* Card Container */}
                <div className="rounded-xl border border-border bg-card/60 p-3 hover:bg-card/90 transition text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {actor?.avatar ? (
                        <img
                          src={actor.avatar}
                          alt={actorName}
                          className="w-5 h-5 rounded-full object-cover border border-border"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[10px] font-medium text-foreground border border-border">
                          {actorInitials || <User className="h-2.5 w-2.5" />}
                        </div>
                      )}
                      <div>
                        <span className="font-medium text-foreground">{actorName}</span>
                        {item.actorRole && item.actorRole !== 'SYSTEM' && (
                          <span className="text-[10px] text-muted-foreground ml-1.5">
                            ({item.actorRole})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-mono">
                        <Clock className="h-2.5 w-2.5" />
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-foreground text-xs leading-relaxed">
                    {item.description || `${item.action} on ${item.targetModel || 'item'}`}
                  </p>

                  {/* Expandable diff / details if available */}
                  {hasDetails && (
                    <div className="pt-1">
                      <button
                        onClick={() => toggleDiff(item._id)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground font-mono transition"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3 w-3" /> Hide audit details
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3 w-3" /> View audit details
                          </>
                        )}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 p-2.5 rounded-lg bg-muted/40 border border-border text-[11px] font-mono overflow-x-auto max-h-48">
                          <pre className="text-muted-foreground whitespace-pre-wrap">
                            {JSON.stringify(item.details, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {meta.pages > 1 && (
        <div className="flex items-center justify-between pt-2 border-t border-border text-xs text-muted-foreground">
          <span>
            Page {meta.page} of {meta.pages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="p-1 rounded border border-border hover:bg-muted disabled:opacity-40 transition"
              title="Previous Page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setPage((p) => Math.min(meta.pages, p + 1))}
              disabled={page >= meta.pages || isFetching}
              className="p-1 rounded border border-border hover:bg-muted disabled:opacity-40 transition"
              title="Next Page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ActivityTimeline;
