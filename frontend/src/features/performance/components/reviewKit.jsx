/**
 * @file reviewKit.jsx
 * @description Shared pieces for the performance review screens (team reviews, my review, detail):
 * review stages and their stepper, the 1–5 rating scale (input and read-only stars), score badges,
 * deadline countdowns, weighted-score maths and the self-vs-manager KPI bar chart.
 * Generic on purpose: any review page can import these.
 */

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Star, Check } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useChartTheme, ChartEmpty } from '../../projects/components/reportKit.jsx';
import { ChartTooltip, ChartLegend } from '../../projects/components/timesheetParts.jsx';
import { TONE_CLS } from '../../projects/components/projectParts.jsx';
import { springs } from '../../../lib/motion.js';

const cn = (...c) => c.filter(Boolean).join(' ');
const DAY = 86_400_000;

// ----------------------------------------------------------------- stages
/** Review stages in flow order. `step` is the 0-based position in the 4-step stepper. */
export const STAGES = ['Active', 'Manager_Review', 'Ready_For_Finalization', 'Finalized'];
export const STAGE = {
  Active: { label: 'Awaiting self-review', short: 'Self-review', who: 'Employee', tone: 'blue', step: 0 },
  Manager_Review: { label: 'Awaiting manager review', short: 'Manager review', who: 'Manager', tone: 'amber', step: 1 },
  Ready_For_Finalization: { label: 'Ready to finalize', short: 'Finalize', who: 'HR', tone: 'violet', step: 2 },
  Finalized: { label: 'Finalized', short: 'Finalized', who: 'Done', tone: 'emerald', step: 3 },
  Cancelled: { label: 'Cancelled', short: 'Cancelled', who: '—', tone: 'slate', step: -1 }
};
/** Legacy 'Self_Review' rows mean the same as 'Active' (waiting for the employee) */
export const stageOf = (status) => (status === 'Self_Review' ? 'Active' : STAGE[status] ? status : 'Active');

/** Stage chip, always with its text label */
export function StagePill({ status, className }) {
  const s = STAGE[stageOf(status)];
  return <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold', TONE_CLS[s.tone], className)}>{s.label}</span>;
}

/**
 * Stage stepper. Compact: 4 small segments (for list rows). Full: labelled steps with optional dates.
 * @param dates optional [selfDate, managerDate, readyDate, finalDate] shown under each step
 */
export function StageStepper({ status, compact = false, dates = [] }) {
  const reduce = useReducedMotion();
  const step = STAGE[stageOf(status)].step;
  const done = (i) => i < step || (i === step && step === 3);
  if (compact) {
    return (
      <div className="flex items-center gap-1" aria-label={`Step ${step + 1} of 4: ${STAGE[stageOf(status)].label}`} role="img">
        {STAGES.map((k, i) => (
          <span
            key={k}
            className={cn('h-1.5 w-6 rounded-full', done(i) ? 'bg-[#00C471]' : i === step ? 'bg-amber-400 dark:bg-amber-500' : 'bg-slate-200 dark:bg-[#1A3125]')}
          />
        ))}
      </div>
    );
  }
  const labels = ['Self-review', 'Manager review', 'HR finalizes', 'Finalized'];
  return (
    <ol className="grid grid-cols-4 gap-2">
      {labels.map((l, i) => {
        const isDone = done(i);
        const isCurrent = i === step && !isDone;
        return (
          <li key={l} className="flex flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={cn('h-0.5 flex-1', i === 0 ? 'opacity-0' : i <= step ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} />
              <motion.span
                initial={reduce ? false : { scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={springs.snappy}
                className={cn(
                  'grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold',
                  isDone && 'border-[#00C471] bg-[#00C471] text-white',
                  isCurrent && 'border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
                  !isDone && !isCurrent && 'border-slate-200 bg-white text-slate-400 dark:border-[#1A3125] dark:bg-[#0A110D]'
                )}
              >
                {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
              </motion.span>
              <span className={cn('h-0.5 flex-1', i === 3 ? 'opacity-0' : i < step ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} />
            </div>
            <span className={cn('mt-1.5 text-xs font-semibold', isCurrent ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-200')}>{l}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{dates[i] ? fmtDate(dates[i]) : isCurrent ? 'In progress' : isDone ? 'Done' : 'Not yet'}</span>
          </li>
        );
      })}
    </ol>
  );
}

// ----------------------------------------------------------------- ratings
/** One wording for the 1–5 scale across the module */
export const RATING_LABELS = { 1: 'Needs improvement', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' };

/** Read-only stars with the number, e.g. ★★★★☆ 4 */
export function RatingStars({ value, showLabel = false }) {
  if (value == null) return <span className="text-xs text-slate-400">Not rated</span>;
  const v = Math.round(Number(value));
  return (
    <span className="inline-flex items-center gap-1" title={RATING_LABELS[v]}>
      <span className="inline-flex" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={cn('h-3.5 w-3.5', n <= v ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} />
        ))}
      </span>
      <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{Number(value)}</span>
      {showLabel && <span className="text-xs text-slate-500 dark:text-slate-400">{RATING_LABELS[v]}</span>}
      <span className="sr-only">{`${value} of 5, ${RATING_LABELS[v]}`}</span>
    </span>
  );
}

/** 1–5 picker (radio group). Shows the word for the chosen value. */
export function RatingInput({ value, onChange, label, disabled = false, id }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={label} id={id} className="inline-flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value != null && n <= value;
          return (
            <motion.button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={`${n} – ${RATING_LABELS[n]}`}
              title={RATING_LABELS[n]}
              disabled={disabled}
              onClick={() => onChange(n)}
              whileTap={reduce || disabled ? undefined : { scale: 0.9 }}
              transition={springs.snappy}
              className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white transition-colors hover:border-amber-300 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer dark:border-[#1A3125] dark:bg-[#0A110D]"
            >
              <Star className={cn('h-4 w-4', on ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} aria-hidden="true" />
            </motion.button>
          );
        })}
      </div>
      <span className={cn('text-xs', value ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-400')}>{value ? `${value} · ${RATING_LABELS[value]}` : 'Not rated yet'}</span>
    </div>
  );
}

// ----------------------------------------------------------------- scores
export const fmtScore = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(2));
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Weighted average of 1–5 ratings: items [{_id, weightage}], ratings { [id]: number }. null when nothing rated. */
export function weightedScore(items = [], ratings = {}) {
  let sum = 0;
  let w = 0;
  for (const it of items) {
    const r = ratings[it._id];
    if (r == null) continue;
    sum += r * (it.weightage || 0);
    w += it.weightage || 0;
  }
  return w > 0 ? Math.round((sum / w) * 100) / 100 : null;
}

/** Small labelled score, e.g. "Self 3.80" */
export function ScoreBadge({ label, value, tone = 'slate' }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px]', TONE_CLS[tone])}>
      <span className="opacity-80">{label}</span>
      <span className="font-bold tabular-nums">{fmtScore(value)}</span>
    </span>
  );
}

// ----------------------------------------------------------------- deadlines
/** Countdown to a deadline: { text, status } where status is good / warning (< 3 days) / critical (overdue) */
export function deadlineInfo(date) {
  if (!date) return null;
  const ms = new Date(date).getTime() - Date.now();
  const days = Math.round(Math.abs(ms) / DAY);
  if (ms < 0) return { text: days < 1 ? 'Overdue today' : `Overdue by ${days} day${days === 1 ? '' : 's'}`, status: 'critical' };
  const hours = Math.round(ms / 3_600_000);
  const text = ms < DAY ? `Due in ${Math.max(1, hours)}h` : `Due in ${days} day${days === 1 ? '' : 's'}`;
  return { text, status: ms < 3 * DAY ? 'warning' : 'good' };
}

/** The deadline that applies to a review right now (self or manager), or null once past both */
export function reviewDeadline(review) {
  const s = stageOf(review?.status);
  if (s === 'Active') return review?.cycleId?.selfReviewDeadline || null;
  if (s === 'Manager_Review') return review?.cycleId?.managerReviewDeadline || null;
  return null;
}

// ----------------------------------------------------------------- charts
/**
 * Self vs manager rating per KPI, grouped bars on one 0–5 axis.
 * @param rows [{ name, self, manager }]
 */
export function KpiCompareBars({ rows, height = 240 }) {
  const t = useChartTheme();
  const has = rows.some((r) => r.self != null || r.manager != null);
  if (!rows.length || !has) return <ChartEmpty>Ratings appear here once the employee or manager has scored the KPIs.</ChartEmpty>;
  const data = rows.map((r) => ({ ...r, fullLabel: r.name, short: r.name.length > 16 ? `${r.name.slice(0, 15)}…` : r.name }));
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
            <XAxis dataKey="short" tick={t.tick} axisLine={false} tickLine={false} interval={0} />
            <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={t.tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => (v == null ? 'Not rated' : `${v} / 5`)} />} />
            <Bar dataKey="self" name="Self rating" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="manager" name="Manager rating" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartLegend items={[{ label: 'Self rating', color: t.series[0] }, { label: 'Manager rating', color: t.series[1] }]} />
    </div>
  );
}
