/**
 * @file ActivityTimeline.jsx
 * @description Activity & audit trail feed for projects, tasks and teams.
 * Uses the app's slate/emerald palette (the shadcn tokens bg-muted/text-foreground are not
 * defined in this Tailwind config, which left the old feed unstyled).
 */

import React, { useState } from 'react';
import {
  History,
  Activity,
  PlusCircle,
  Edit3,
  Trash2,
  CheckCircle,
  Archive,
  RotateCcw,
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
import { Select } from '../../../components/common/Select.jsx';

const ACTION_STYLES = [
  { match: ['CREATE', 'INSTANTIATE', 'IMPORT'], icon: PlusCircle, label: 'Created', tone: 'emerald' },
  { match: ['DELETE'], icon: Trash2, label: 'Deleted', tone: 'rose' },
  { match: ['ARCHIVE'], icon: Archive, label: 'Archived', tone: 'amber' },
  { match: ['RESTORE'], icon: RotateCcw, label: 'Restored', tone: 'blue' },
  { match: ['APPROVE', 'COMPLETE', 'SUBMIT'], icon: CheckCircle, label: 'Approved', tone: 'emerald' },
  { match: ['UPDATE', 'CHANGE', 'LOG_TIME'], icon: Edit3, label: 'Updated', tone: 'blue' }
];

const TONES = {
  emerald: { chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60', dot: 'bg-emerald-500 text-white' },
  rose: { chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60', dot: 'bg-rose-500 text-white' },
  amber: { chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60', dot: 'bg-amber-500 text-white' },
  blue: { chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60', dot: 'bg-blue-500 text-white' },
  slate: { chip: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-[#1A3125]', dot: 'bg-slate-500 text-white' }
};

const humanize = (s = '') => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const getActionStyle = (action = '') => {
  const act = action.toUpperCase();
  const found = ACTION_STYLES.find((s) => s.match.some((m) => act.includes(m)));
  const style = found || { icon: Activity, label: humanize(act) || 'Activity', tone: 'slate' };
  return { ...style, ...TONES[style.tone] };
};

// Returns null for values a non-technical reader can't use (ids, raw sub-documents), so the row is hidden
const formatValue = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) {
    const parts = v.map(formatValue);
    if (parts.some((p) => p === null)) return null;
    return parts.length ? parts.join(', ') : '—';
  }
  if (typeof v === 'object') return v.name || v.title || v.code || null;
  if (typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v)) return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString();
  return String(v);
};

const HIDDEN_KEYS = ['projectId', 'taskId', 'teamId', 'targetId', '_id', '__v', 'updatedAt', 'createdAt', 'isDeleted', 'deletedAt', 'deletedBy', 'membershipHistory', 'members'];

// Turn {before, after} into changed-field rows; otherwise list the plain detail fields
const detailRows = (details) => {
  if (!details || typeof details !== 'object') return [];
  const { before, after } = details;
  if (before || after) {
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    return [...keys]
      .filter((k) => !HIDDEN_KEYS.includes(k) && JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]))
      .map((k) => ({ field: humanize(k), from: formatValue(before?.[k]), to: formatValue(after?.[k]) }))
      .filter((r) => r.from !== null && r.to !== null);
  }
  return Object.entries(details)
    .filter(([k, v]) => !HIDDEN_KEYS.includes(k) && v !== undefined)
    .map(([k, v]) => ({ field: humanize(k), to: formatValue(v) }))
    .filter((r) => r.to !== null);
};

const formatTimestamp = (dateString) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const diffMins = Math.floor((Date.now() - date) / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
  if (diffMins < 10080) return `${Math.floor(diffMins / 1440)}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

export const ActivityTimeline = ({
  entityType,
  entityId,
  targetType = entityType || 'task', // 'project' | 'task' | 'team' (entityType/entityId accepted as aliases)
  targetId = entityId,
  title = 'Activity'
}) => {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [expanded, setExpanded] = useState({});

  const args = { id: targetId, page, limit: 20, action: actionFilter || undefined };
  const projectQuery = useGetProjectActivitiesQuery(args, { skip: targetType !== 'project' || !targetId });
  const taskQuery = useGetTaskActivitiesQuery(args, { skip: targetType !== 'task' || !targetId });
  const teamQuery = useGetTeamActivitiesQuery(args, { skip: targetType !== 'team' || !targetId });
  const activeQuery = targetType === 'project' ? projectQuery : targetType === 'team' ? teamQuery : taskQuery;

  const { data: response, isLoading, isFetching } = activeQuery;
  const activities = response?.data?.data || [];
  const meta = response?.data?.meta || { total: 0, pages: 1, page: 1 };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#1A3125]">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
            {meta.total || 0}
          </span>
        </div>

        <Select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
        >
          <option value="">All actions</option>
          <option value="CREATE">Created</option>
          <option value="UPDATE">Updated</option>
          <option value="DELETE">Deleted</option>
        </Select>
      </div>

      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
          <span>Loading activity history...</span>
        </div>
      ) : activities.length === 0 ? (
        <div className="py-12 text-center rounded-2xl border border-dashed border-slate-200 dark:border-[#1A3125]">
          <FileText className="h-8 w-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No activity recorded yet</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Changes to this {targetType} will appear here.</p>
        </div>
      ) : (
        <ol className="relative space-y-3 pl-9 before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-slate-200 dark:before:bg-[#1A3125]">
          {activities.map((item) => {
            const style = getActionStyle(item.action);
            const Icon = style.icon;
            const actorName = item.actorId?.name || item.actorEmail || 'System';
            const initials = actorName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
            const rows = detailRows(item.details);
            const isOpen = Boolean(expanded[item._id]);

            return (
              <li key={item._id} className="relative">
                <span className={`absolute -left-9 top-3 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white dark:ring-[#111D17] ${style.dot}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>

                <div className="rounded-2xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] p-3.5 hover:border-emerald-500/40 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.actorId?.avatar ? (
                        <img src={item.actorId.avatar} alt={actorName} className="h-8 w-8 rounded-full object-cover border border-slate-200 dark:border-[#1A3125] shrink-0" />
                      ) : (
                        <div className="h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[11px] font-bold shrink-0">
                          {initials || 'SY'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {actorName}
                          {item.actorRole && item.actorRole !== 'SYSTEM' && (
                            <span className="ml-1.5 font-normal text-[11px] text-slate-400">{item.actorRole}</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.description || `${humanize(item.action)} on ${item.targetModel || targetType}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${style.chip}`}>
                        {style.label}
                      </span>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1" title={item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}>
                        <Clock className="h-3 w-3" />
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                  </div>

                  {rows.length > 0 && (
                    <div className="mt-2.5 pl-10">
                      <button
                        type="button"
                        onClick={() => setExpanded((p) => ({ ...p, [item._id]: !p[item._id] }))}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        {isOpen ? 'Hide details' : `View details (${rows.length})`}
                      </button>

                      {isOpen && (
                        <dl className="mt-2 divide-y divide-slate-100 dark:divide-[#1A3125] rounded-xl border border-slate-100 dark:border-[#1A3125] bg-slate-50 dark:bg-[#0A110D] text-[11px]">
                          {rows.map((r) => (
                            <div key={r.field} className="grid grid-cols-[120px_1fr] gap-3 px-3 py-2">
                              <dt className="font-semibold text-slate-500 dark:text-slate-400 truncate">{r.field}</dt>
                              <dd className="text-slate-700 dark:text-slate-200 break-words">
                                {r.from !== undefined && (
                                  <>
                                    <span className="line-through text-slate-400">{r.from}</span>
                                    <span className="mx-1.5 text-slate-400">→</span>
                                  </>
                                )}
                                <span className="font-medium">{r.to}</span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {meta.pages > 1 && (
        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#1A3125] text-xs text-slate-500">
          <span>
            Page {meta.page} of {meta.pages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#1A3125] hover:bg-slate-50 dark:hover:bg-[#13221B] disabled:opacity-40 cursor-pointer"
              title="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(meta.pages, p + 1))}
              disabled={page >= meta.pages || isFetching}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#1A3125] hover:bg-slate-50 dark:hover:bg-[#13221B] disabled:opacity-40 cursor-pointer"
              title="Next page"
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
