/**
 * @file ProjectFilterToolbar.jsx
 * @description Multi-Criteria Filter & Search Toolbar for Project Charters.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, responsive pills.
 */

import React from 'react';
import {
  Search,
  X,
  RotateCcw,
  AlertCircle,
  Command
} from 'lucide-react';

export const ProjectFilterToolbar = ({
  filters,
  onChange,
  onOpenGlobalSearch
}) => {
  const {
    search = '',
    status = '',
    priority = '',
    overdue = false
  } = filters;

  const statusOptions = [
    { id: '', label: 'All Status' },
    { id: 'planning', label: 'Planning' },
    { id: 'in_progress', label: 'In Progress' },
    { id: 'on_hold', label: 'On Hold' },
    { id: 'completed', label: 'Completed' }
  ];

  const priorityOptions = [
    { id: '', label: 'All Priorities' },
    { id: 'low', label: 'Low' },
    { id: 'medium', label: 'Medium' },
    { id: 'high', label: 'High' },
    { id: 'urgent', label: 'Urgent' }
  ];

  const updateField = (key, value) => {
    onChange({ ...filters, [key]: value, page: 1 });
  };

  const clearAllFilters = () => {
    onChange({ search: '', status: '', priority: '', overdue: false, page: 1 });
  };

  const hasActiveFilters = Boolean(search || status || priority || overdue);

  return (
    <div className="space-y-3 bg-card/40 border border-border/80 rounded-2xl p-4 shadow-xs">
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input Bar */}
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => updateField('search', e.target.value)}
            placeholder="Search projects by name, code, or description..."
            className="w-full pl-10 pr-9 py-2 rounded-xl text-xs bg-background border border-input text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-emerald-500 transition"
          />
          {search && (
            <button
              onClick={() => updateField('search', '')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Global Omnisearch & Overdue Toggles */}
        <div className="flex items-center gap-2">
          {onOpenGlobalSearch && (
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer"
            >
              <Command className="h-3.5 w-3.5 text-emerald-500" />
              <span>Omnisearch</span>
              <kbd className="hidden sm:inline-block px-1 py-0.2 text-[9px] font-mono text-muted-foreground bg-muted border border-border rounded">
                ⌘K
              </kbd>
            </button>
          )}

          <button
            type="button"
            onClick={() => updateField('overdue', !overdue)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer border ${
              overdue
                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30'
                : 'border-border bg-background hover:bg-muted text-muted-foreground'
            }`}
          >
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Overdue</span>
          </button>
        </div>
      </div>

      {/* Filter Selector Pills Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
        <div className="flex flex-wrap items-center gap-2">
          {/* Status Pills */}
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-muted/40 border border-border text-xs">
            {statusOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateField('status', opt.id)}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer text-[11px] ${
                  status === opt.id
                    ? 'bg-background text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Priority Dropdown */}
          <select
            value={priority}
            onChange={(e) => updateField('priority', e.target.value)}
            className="text-xs bg-background border border-input rounded-xl px-2.5 py-1.5 text-foreground focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
          >
            {priorityOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Clear Filters Action */}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-rose-500 transition cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset filters</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default ProjectFilterToolbar;
