/**
 * @file cycleKit.jsx
 * @description Shared pieces for the appraisal cycle screens (list, form, detail, progress):
 * status vocabulary, period and date formatting, the cycle timeline and the review stage funnel.
 * Dates are stored as UTC midnight, so every date here is read and printed in UTC.
 */

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useChartTheme } from '../../projects/components/reportKit.jsx';
import { Chip } from '../../projects/components/projectParts.jsx';
import { springs } from '../../../lib/motion.js';

const cn = (...c) => c.filter(Boolean).join(' ');

export const CYCLE_STATUS = {
  Draft: { label: 'Draft', tone: 'slate' },
  Active: { label: 'Active', tone: 'emerald' },
  Closed: { label: 'Closed', tone: 'violet' }
};
export const CycleStatusChip = ({ status }) => <Chip meta={CYCLE_STATUS[status] || { label: status, tone: 'slate' }} />;

/** One word per point on the 1-5 scale, used everywhere a rating is shown */
export const RATING_LABELS = { 1: 'Unsatisfactory', 2: 'Needs improvement', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' };

/** "Q3 2026" or "Annual 2026" */
export const periodLabel = (c) =>
  !c ? '—' : c.periodType === 'annual' || !c.periodQuarter || c.periodQuarter === 'None' ? `Annual ${c.periodYear}` : `${c.periodQuarter} ${c.periodYear}`;

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
/** YYYY-MM-DD for date inputs */
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const fmtRating = (v) => (v == null ? '—' : Number(v).toFixed(2));

/** Today as UTC midnight, so comparisons with stored dates are day-accurate */
const todayUtc = () => {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
};
export const isPast = (d) => !!d && new Date(d).getTime() < todayUtc();

/**
 * Start → self deadline → manager deadline → end, with a "today" marker.
 * Labels sit in a grid under the bar (not under each dot), so close dates never overlap.
 */
export function CycleTimeline({ startDate, selfReviewDeadline, managerReviewDeadline, endDate, compact = false }) {
  const reduce = useReducedMotion();
  const points = [
    { key: 'start', label: 'Starts', date: startDate },
    { key: 'self', label: 'Self-review due', date: selfReviewDeadline },
    { key: 'mgr', label: 'Manager review due', date: managerReviewDeadline },
    { key: 'end', label: 'Ends', date: endDate }
  ];
  const times = points.map((p) => (p.date ? new Date(p.date).getTime() : NaN)).filter((t) => !Number.isNaN(t));
  if (times.length < 2) return <p className="text-xs text-slate-500 dark:text-slate-400">Pick the dates to see the timeline.</p>;
  const min = Math.min(...times);
  const max = Math.max(...times);
  const span = max - min || 1;
  const at = (d) => ((new Date(d).getTime() - min) / span) * 100;
  const today = todayUtc();
  const todayPct = ((today - min) / span) * 100;
  const elapsed = Math.max(0, Math.min(100, todayPct));
  const todayText = today < min ? 'Not started yet' : today > max ? 'Finished' : null;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="relative mx-2 pt-5">
        <div className="relative h-1.5 rounded-full bg-slate-100 dark:bg-[#1A3125]">
          <motion.div
            className="absolute inset-y-0 left-0 origin-left rounded-full bg-emerald-200 dark:bg-[#00C471]/30"
            style={{ width: `${elapsed}%` }}
            initial={{ scaleX: reduce ? 1 : 0 }}
            animate={{ scaleX: 1 }}
            transition={reduce ? { duration: 0 } : springs.gentle}
          />
          {points.map((p, i) =>
            p.date ? (
              <span
                key={p.key}
                title={`${p.label}: ${fmtDate(p.date)}`}
                className="absolute top-1/2 grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-slate-700 text-[8px] font-bold text-white dark:border-[#111D17] dark:bg-slate-200 dark:text-slate-900"
                style={{ left: `${at(p.date)}%` }}
              >
                {i + 1}
              </span>
            ) : null
          )}
        </div>
        {!todayText && (
          <span className="absolute top-0 -translate-x-1/2 text-center" style={{ left: `${todayPct}%` }}>
            <span className="block whitespace-nowrap text-[10px] font-semibold text-[#049856] dark:text-emerald-300">Today</span>
            <span className="mx-auto block h-5 w-0.5 rounded bg-[#00C471]" aria-hidden="true" />
          </span>
        )}
      </div>
      <ol className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 md:grid-cols-4')}>
        {points.map((p, i) => (
          <li key={p.key} className="flex items-start gap-1.5 text-xs">
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-slate-700 text-[8px] font-bold text-white dark:bg-slate-200 dark:text-slate-900">{i + 1}</span>
            <span className="min-w-0">
              <span className="block text-slate-500 dark:text-slate-400">{p.label}</span>
              <span className={cn('block font-semibold tabular-nums', p.key !== 'start' && p.key !== 'end' && isPast(p.date) ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-800 dark:text-slate-100')}>
                {fmtDate(p.date)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {todayText && <p className="text-xs text-slate-500 dark:text-slate-400">{todayText}</p>}
    </div>
  );
}

/** Review stages in workflow order; colours are fixed per stage so every chart reads the same */
export const STAGES = [
  { key: 'selfPending', label: 'Awaiting self-review', series: 2 },
  { key: 'managerPending', label: 'Awaiting manager', series: 1 },
  { key: 'ready', label: 'Ready to finalize', series: 3 },
  { key: 'finalized', label: 'Finalized', series: 0 }
];
export function useStageColors() {
  const t = useChartTheme();
  return STAGES.map((s) => t.series[s.series]);
}

/** Map progress statusCounts onto the stage keys the cycle list uses */
export const stagesFromStatusCounts = (sc = {}) => ({
  selfPending: sc.Active || 0,
  managerPending: sc.Manager_Review || 0,
  ready: sc.Ready_For_Finalization || 0,
  finalized: sc.Finalized || 0
});

/** One stacked bar of where every review in a cycle stands, with a legend that carries the counts */
export function StageFunnel({ stats, total }) {
  const colors = useStageColors();
  const reduce = useReducedMotion();
  const sum = STAGES.reduce((s, st) => s + (stats?.[st.key] || 0), 0);
  const base = Math.max(total || 0, sum);
  if (!base) return <p className="text-xs text-slate-500 dark:text-slate-400">No reviews yet. They are created when the cycle is launched.</p>;
  return (
    <div className="space-y-2">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="img" aria-label={STAGES.map((s) => `${s.label}: ${stats?.[s.key] || 0}`).join(', ')}>
        {STAGES.map((s, i) => {
          const v = stats?.[s.key] || 0;
          return v ? (
            <motion.span
              key={s.key}
              className="h-full origin-left"
              style={{ width: `${(v / base) * 100}%`, background: colors[i] }}
              initial={{ scaleX: reduce ? 1 : 0 }}
              animate={{ scaleX: 1 }}
              transition={reduce ? { duration: 0 } : springs.gentle}
            />
          ) : null;
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        {STAGES.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors[i] }} aria-hidden="true" />
            {s.label}
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{stats?.[s.key] || 0}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Department scope as chips; an empty list means the whole company */
export function DepartmentChips({ departments, max = 4 }) {
  const list = (departments || []).filter(Boolean);
  if (!list.length) return <Chip meta={{ label: 'All departments', tone: 'emerald' }} />;
  const shown = list.slice(0, max);
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((d) => (
        <Chip key={d._id || d} meta={{ label: d.name || 'Department', tone: 'slate' }} />
      ))}
      {list.length > max && <Chip meta={{ label: `+${list.length - max} more`, tone: 'slate' }} />}
    </span>
  );
}
