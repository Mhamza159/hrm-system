/**
 * @file TaskFilterToolbar.jsx
 * @description One-row task filters: search, project, status, priority and quick toggles
 * (my tasks, needs my review, overdue). Wraps on narrow screens.
 */

import React from 'react';
import { AlertCircle, Command, RotateCcw, Search, ShieldCheck, User, X } from 'lucide-react';
import { TASK_PRIORITY, TASK_STATUS } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const EMPTY_TASK_FILTERS = { search: '', status: '', priority: '', projectId: '', overdue: false, mine: false, review: false };

const selectCls =
  'h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 focus:border-[#00C471] dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200 cursor-pointer';

function Toggle({ on, onClick, icon: Icon, children, tone = 'emerald' }) {
  const onCls =
    tone === 'rose'
      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300'
      : 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300';
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
        on ? onCls : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300 dark:hover:bg-[#13221B]'
      }`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {children}
    </button>
  );
}

export const TaskFilterToolbar = ({ filters, onChange, onOpenGlobalSearch, projects = [], showMine = false, showReview = false }) => {
  const f = { ...EMPTY_TASK_FILTERS, ...filters };
  const set = (key, value) => onChange({ ...f, [key]: value });
  const active = Object.keys(EMPTY_TASK_FILTERS).some((k) => f[k] !== EMPTY_TASK_FILTERS[k]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={f.search}
          onChange={(e) => set('search', e.target.value)}
          placeholder="Search title, code or description"
          aria-label="Search tasks"
          className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 focus:border-[#00C471] dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-100"
        />
        {f.search && (
          <button type="button" onClick={() => set('search', '')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {projects.length > 0 && (
        <Select value={f.projectId} onChange={(e) => set('projectId', e.target.value)} aria-label="Project" className={`${selectCls} max-w-[200px]`}>
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.code ? `${p.code} · ${p.name}` : p.name}
            </option>
          ))}
        </Select>
      )}

      <Select value={f.status} onChange={(e) => set('status', e.target.value)} aria-label="Status" className={selectCls}>
        <option value="">Any status</option>
        {Object.entries(TASK_STATUS).map(([id, m]) => (
          <option key={id} value={id}>
            {m.label}
          </option>
        ))}
      </Select>

      <Select value={f.priority} onChange={(e) => set('priority', e.target.value)} aria-label="Priority" className={selectCls}>
        <option value="">Any priority</option>
        {Object.entries(TASK_PRIORITY).map(([id, m]) => (
          <option key={id} value={id}>
            {m.label}
          </option>
        ))}
      </Select>

      {showMine && (
        <Toggle on={f.mine} onClick={() => set('mine', !f.mine)} icon={User}>
          My tasks
        </Toggle>
      )}
      {showReview && (
        <Toggle on={f.review} onClick={() => set('review', !f.review)} icon={ShieldCheck}>
          Needs my review
        </Toggle>
      )}
      <Toggle on={f.overdue} onClick={() => set('overdue', !f.overdue)} icon={AlertCircle} tone="rose">
        Overdue
      </Toggle>

      {active && (
        <button type="button" onClick={() => onChange({ ...EMPTY_TASK_FILTERS })} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
        </button>
      )}

      {onOpenGlobalSearch && (
        <button type="button" onClick={onOpenGlobalSearch} title="Search everything (Ctrl+K)" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300 dark:hover:bg-[#13221B] cursor-pointer">
          <Command className="h-3.5 w-3.5" aria-hidden="true" /> Search all
        </button>
      )}
    </div>
  );
};

export default TaskFilterToolbar;
