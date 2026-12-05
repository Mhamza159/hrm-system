/**
 * @file templateParts.jsx
 * @description Shared pieces for the checklist template screens (list, builder, detail):
 * type chip, offset wording, category colours, the category mix bar and the offset timelines.
 * Category colours come from the chart theme in CATEGORY_ORDER, so a category keeps its colour everywhere.
 */

import React, { useMemo } from 'react';
import { Chip } from '../../projects/components/projectParts.jsx';
import { useChartTheme } from '../../projects/components/reportKit.jsx';
import { CATEGORIES, CATEGORY_ORDER, ASSIGNEES } from './lifecycleKit.jsx';

export const TEMPLATE_TYPES = {
  onboarding: { label: 'Onboarding', tone: 'emerald' },
  offboarding: { label: 'Offboarding', tone: 'violet' }
};
export const TypeChip = ({ type }) => <Chip meta={TEMPLATE_TYPES[type] || { label: type, tone: 'slate' }} />;

export const OFFSET_MIN = -30;
export const OFFSET_MAX = 180;

/** Where offsets count from, per template type */
export const anchorOf = (type) => (type === 'offboarding' ? 'last working day' : 'joining');

const minus = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n));
/** Short axis label: "Day −5", "Day 0", "Day 14" */
export const dayLabel = (n) => `Day ${minus(Number(n) || 0)}`;

/** Plain words: "3 days after joining", "On the last working day", "5 days before last working day" */
export function describeOffset(n, type) {
  const v = Number(n) || 0;
  const anchor = type === 'offboarding' ? 'the last working day' : 'joining';
  if (v === 0) return type === 'offboarding' ? 'On the last working day' : 'On the joining day';
  const d = `${Math.abs(v)} day${Math.abs(v) === 1 ? '' : 's'}`;
  return `${d} ${v < 0 ? 'before' : 'after'} ${anchor}`;
}

/** "Day −5 to day 14", "Day 3", or a dash when there are no tasks */
export function spanLabel(tasks = []) {
  if (!tasks.length) return '—';
  const offs = tasks.map((t) => Number(t.dueDaysOffset) || 0);
  const lo = Math.min(...offs);
  const hi = Math.max(...offs);
  return lo === hi ? dayLabel(lo) : `Day ${minus(lo)} to day ${minus(hi)}`;
}

/** category → colour, fixed by CATEGORY_ORDER position */
export function useCategoryColors() {
  const t = useChartTheme();
  return useMemo(() => Object.fromEntries(CATEGORY_ORDER.map((c, i) => [c, t.series[i]])), [t.series]);
}

/** [{ category, count }] in CATEGORY_ORDER, only categories that have tasks */
export const categoryCounts = (tasks = []) =>
  CATEGORY_ORDER.map((c) => ({ category: c, count: tasks.filter((t) => t.category === c).length })).filter((r) => r.count > 0);

/** Swatch + label, text stays slate */
export function CategoryKey({ category, color, count }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden="true" />
      {CATEGORIES[category]?.label || category}
      {count != null && <span className="tabular-nums text-slate-400">{count}</span>}
    </span>
  );
}

/** One horizontal bar split by category share, with a labelled key underneath */
export function CategoryMixBar({ tasks = [], legend = true }) {
  const colors = useCategoryColors();
  const rows = categoryCounts(tasks);
  const total = tasks.length;
  if (!total) return <p className="text-xs text-slate-400">No tasks yet</p>;
  const summary = rows.map((r) => `${CATEGORIES[r.category]?.label || r.category} ${r.count}`).join(', ');
  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="img" aria-label={`Tasks by category: ${summary}`}>
        {rows.map((r) => (
          <span key={r.category} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(r.count / total) * 100}%`, background: colors[r.category] }} title={`${CATEGORIES[r.category]?.label}: ${r.count}`} />
        ))}
      </div>
      {legend && (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {rows.map((r) => (
            <CategoryKey key={r.category} category={r.category} color={colors[r.category]} count={r.count} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Narrow vertical timeline: one block per category, tasks in offset order. Used as the builder's live preview. */
export function TimelineByCategory({ tasks = [], type }) {
  const colors = useCategoryColors();
  const groups = CATEGORY_ORDER.map((c) => ({
    category: c,
    items: tasks
      .map((t, i) => ({ ...t, i, off: Number(t.dueDaysOffset) || 0 }))
      .filter((t) => t.category === c)
      .sort((a, b) => a.off - b.off)
  })).filter((g) => g.items.length);
  if (!groups.length) return <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">Add a task to see the timeline.</p>;
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.category}>
          <CategoryKey category={g.category} color={colors[g.category]} count={g.items.length} />
          <ol className="mt-2 space-y-1.5 border-l border-slate-200 pl-3 dark:border-[#1A3125]">
            {g.items.map((t) => (
              <li key={t.i} className="relative text-xs">
                <span className="absolute -left-[16.5px] top-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#111D17]" style={{ background: colors[g.category] }} aria-hidden="true" />
                <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{dayLabel(t.off)}</span>
                <span className="text-slate-600 dark:text-slate-300"> · {t.title?.trim() || 'Untitled task'}</span>
                <span className="block text-[11px] text-slate-400">{describeOffset(t.off, type)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

/**
 * Swimlanes: one row per category, a dot per task placed on a shared day axis, day 0 marked.
 * Each dot is focusable and shows the task on hover or focus.
 */
export function OffsetLanes({ tasks = [], type }) {
  const colors = useCategoryColors();
  const items = tasks.map((t, i) => ({ ...t, i, off: Number(t.dueDaysOffset) || 0 }));
  if (!items.length) return <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">No tasks in this template.</p>;
  const lo = Math.min(0, ...items.map((t) => t.off));
  const hi = Math.max(0, ...items.map((t) => t.off));
  const range = hi - lo || 1;
  const pos = (v) => `${4 + ((v - lo) / range) * 92}%`;
  const lanes = CATEGORY_ORDER.filter((c) => items.some((t) => t.category === c));
  return (
    <div className="space-y-2">
      {lanes.map((c) => (
        <div key={c} className="grid grid-cols-[96px_1fr] items-center gap-3">
          <CategoryKey category={c} color={colors[c]} />
          <div className="relative h-7 rounded-md bg-slate-50 dark:bg-[#0A110D]">
            <span className="absolute inset-y-0 w-px bg-slate-300 dark:bg-slate-600" style={{ left: pos(0) }} aria-hidden="true" />
            {items
              .filter((t) => t.category === c)
              .map((t) => (
                <span key={t.i} className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pos(t.off) }}>
                  <span
                    tabIndex={0}
                    className="block h-3 w-3 cursor-default rounded-full ring-2 ring-white transition-transform hover:scale-125 focus-visible:scale-125 focus-visible:outline-none focus-visible:ring-[#00C471] dark:ring-[#111D17]"
                    style={{ background: colors[c] }}
                    aria-label={`${t.title}, ${describeOffset(t.off, type)}`}
                  />
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-max max-w-[220px] -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md group-hover:block group-focus-within:block dark:border-[#1A3125] dark:bg-[#111D17]">
                    <span className="block font-semibold text-slate-900 dark:text-white">{t.title}</span>
                    <span className="block text-slate-500 dark:text-slate-400">
                      {describeOffset(t.off, type)} · {ASSIGNEES[t.roleAssignee] || t.roleAssignee}
                    </span>
                  </span>
                </span>
              ))}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[96px_1fr] gap-3 text-[11px] tabular-nums text-slate-400">
        <span />
        <div className="relative h-4">
          {/* skip end labels that would sit on top of the day-0 label */}
          {[...new Set([lo, 0, hi])].filter((v) => v === 0 || Math.abs(v) / range > 0.15).map((v) => (
            <span key={v} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pos(v) }}>
              {v === 0 ? (type === 'offboarding' ? 'Last day' : 'Joining') : dayLabel(v)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
