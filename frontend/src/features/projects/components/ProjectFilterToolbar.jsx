/**
 * @file ProjectFilterToolbar.jsx
 * @description One-row filter bar for the project portfolio: search, status, priority,
 * overdue, reset, omnisearch and the grid/list switch.
 */

import React from 'react';
import { Search, X, RotateCcw, AlertCircle, Command, LayoutGrid, List } from 'lucide-react';
import { inputCls } from '../../../components/common/kit.jsx';
import { PROJECT_STATUS, TASK_PRIORITY } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const selectCls = 'h-9 rounded-lg border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#0A110D] px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 cursor-pointer';
const pill = (on) =>
  `h-9 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
    on
      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-500/10 dark:text-rose-300'
      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-300 dark:hover:bg-[#13221B]'
  }`;

export const ProjectFilterToolbar = ({ filters, onChange, onOpenGlobalSearch, view, onViewChange, hideStatus = false }) => {
  const { search = '', status = '', priority = '', overdue = false } = filters;
  const set = (key, value) => onChange({ ...filters, [key]: value });
  const active = Boolean(search || status || priority || overdue);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => set('search', e.target.value)}
          placeholder="Search by name, code or description"
          aria-label="Search projects"
          className={`${inputCls} h-9 pl-9 pr-8 text-xs`}
        />
        {search && (
          <button type="button" onClick={() => set('search', '')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!hideStatus && (
        <Select value={status} onChange={(e) => set('status', e.target.value)} aria-label="Status" className={selectCls}>
          <option value="">Any status</option>
          {Object.entries(PROJECT_STATUS)
            .filter(([k]) => k !== 'archived')
            .map(([k, m]) => (
              <option key={k} value={k}>{m.label}</option>
            ))}
        </Select>
      )}

      <Select value={priority} onChange={(e) => set('priority', e.target.value)} aria-label="Priority" className={selectCls}>
        <option value="">Any priority</option>
        {Object.entries(TASK_PRIORITY).map(([k, m]) => (
          <option key={k} value={k}>{m.label}</option>
        ))}
      </Select>

      <button type="button" onClick={() => set('overdue', !overdue)} aria-pressed={overdue} className={pill(overdue)}>
        <AlertCircle className="h-3.5 w-3.5" />
        Overdue
      </button>

      {active && (
        <button
          type="button"
          onClick={() => onChange({ search: '', status: '', priority: '', overdue: false })}
          className="h-9 inline-flex items-center gap-1 px-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      )}

      {onOpenGlobalSearch && (
        <button type="button" onClick={onOpenGlobalSearch} className={pill(false)} title="Search projects, tasks and teams">
          <Command className="h-3.5 w-3.5 text-[#00C471]" />
          Search all
        </button>
      )}

      {onViewChange && (
        <div className="inline-flex h-9 rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Layout">
          {[
            ['grid', LayoutGrid, 'Grid view'],
            ['list', List, 'List view']
          ].map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => onViewChange(v)}
              aria-pressed={view === v}
              aria-label={label}
              title={label}
              className={`grid w-8 place-items-center rounded-md transition-colors cursor-pointer ${
                view === v ? 'bg-[#00C471] text-white' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#13221B]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ProjectFilterToolbar;
