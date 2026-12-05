/**
 * @file timesheetParts.jsx
 * @description Shared pieces for the timesheet and report pages: UTC week maths (the backend stores
 * every entry at UTC midnight and weeks start on Monday), the week switcher, entry statuses and a
 * chart/table toggle.
 */

import React from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { btn } from '../../../components/common/kit.jsx';

const DAY = 86400000;

/** Monday 00:00 UTC of the week holding `d` (read in the viewer's calendar) */
export function mondayOf(d = new Date()) {
  const x = new Date(d);
  const utc = Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const dow = new Date(utc).getUTCDay();
  return new Date(utc - ((dow + 6) % 7) * DAY);
}
/** Monday 00:00 UTC of the week holding a stored (UTC midnight) date */
export function storedMonday(d) {
  const x = new Date(d);
  const utc = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  return new Date(utc - ((new Date(utc).getUTCDay() + 6) % 7) * DAY);
}
export const addDays =(d, n) => new Date(new Date(d).getTime() + n * DAY);
/** YYYY-MM-DD of a stored (UTC midnight) date */
export const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
/** Today as YYYY-MM-DD in the company time zone (the backend uses the same one to block future days) */
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
/** A timesheet records work already done: days after today cannot be logged */
export const isFutureDay = (iso) => iso > todayIso();
export const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

const fmt = (d, opts) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
export const dayName = (d) => fmt(d, { weekday: 'short' });
export const dayNum = (d) => fmt(d, { day: 'numeric', month: 'short' });
export const weekRange = (monday) => `${fmt(monday, { month: 'short', day: 'numeric' })} – ${fmt(addDays(monday, 6), { month: 'short', day: 'numeric', year: 'numeric' })}`;

/** Round to 2 decimals so 0.1 + 0.2 sums read as 0.3 */
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const ENTRY_STATUS = {
  draft: { label: 'Draft', tone: 'slate' },
  submitted: { label: 'Submitted', tone: 'blue' },
  approved: { label: 'Approved', tone: 'emerald' },
  rejected: { label: 'Rejected', tone: 'rose' }
};
/** Only drafts and rejected entries are still the owner's to change */
export const isEditable = (entry) => entry?.status === 'draft' || entry?.status === 'rejected';

/** Previous / next / this week, with the range as the label */
export function WeekSwitcher({ monday, onChange, weekNumber }) {
  const thisWeek = mondayOf();
  const isThisWeek = monday.getTime() === thisWeek.getTime();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#1A3125]">
        <button type="button" onClick={() => onChange(addDays(monday, -7))} aria-label="Previous week" className="grid h-9 w-9 place-items-center rounded-l-lg text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-[#13221B] cursor-pointer">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="flex items-center gap-2 border-x border-slate-200 px-3 text-xs font-semibold text-slate-800 dark:border-[#1A3125] dark:text-slate-100">
          <CalendarDays className="h-3.5 w-3.5 text-[#00C471]" aria-hidden="true" />
          <span className="tabular-nums">{weekRange(monday)}</span>
          {weekNumber && <span className="font-mono text-[11px] font-normal text-slate-400">{weekNumber}</span>}
        </span>
        <button type="button" onClick={() => onChange(addDays(monday, 7))} aria-label="Next week" className="grid h-9 w-9 place-items-center rounded-r-lg text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-[#13221B] cursor-pointer">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {!isThisWeek && (
        <button type="button" onClick={() => onChange(thisWeek)} className={btn.ghost}>
          This week
        </button>
      )}
    </div>
  );
}

/** Small "Chart | Table" switch for report panels */
export function ViewToggle({ asTable, onChange, icons: [ChartIcon, TableIcon] }) {
  return (
    <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Chart or table">
      {[
        [false, ChartIcon, 'Chart'],
        [true, TableIcon, 'Table']
      ].map(([v, Icon, l]) => (
        <button
          key={l}
          type="button"
          aria-pressed={asTable === v}
          onClick={() => onChange(v)}
          className={`inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold cursor-pointer ${asTable === v ? 'bg-slate-100 text-slate-900 dark:bg-[#1A3125] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {l}
        </button>
      ))}
    </div>
  );
}

/** Recharts tooltip in the house style: label, then one line per series with its swatch */
export function ChartTooltip({ active, payload, label, format = (v) => v }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[11rem] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      <p className="mb-1 font-semibold text-slate-900 dark:text-white">{payload[0]?.payload?.fullLabel || label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="tabular-nums text-slate-900 dark:text-white">{format(p.value, p)}</span>
        </p>
      ))}
    </div>
  );
}

/** Legend row printed under a chart, text in slate, swatch in the series colour */
export function ChartLegend({ items }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-4 text-xs text-slate-600 dark:text-slate-300">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden="true" />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
