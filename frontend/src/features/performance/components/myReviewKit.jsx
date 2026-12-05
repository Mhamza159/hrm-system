/**
 * @file myReviewKit.jsx
 * @description Pieces for the employee's own appraisal (My Review) and the profile performance tab:
 * the 1–5 rating vocabulary, a labelled rating input, the review stage stepper, the history chart
 * and table, the result card, self vs manager bars, the peer feedback inbox and the scoring explainer.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Award, TrendingUp, MessageSquareQuote, Inbox, Send, Lock, CalendarClock, ShieldCheck, Users } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { toast } from 'sonner';
import { useGetEmployeePerformanceHistoryQuery, useGetMyPeerRequestsQuery, useSubmitPeerFeedbackMutation } from '../performanceApi.js';
import { ChartCard, ChartEmpty, Explainer, StatusPill, useChartTheme, fmtPct } from '../../projects/components/reportKit.jsx';
import { ChartTooltip, ChartLegend } from '../../projects/components/timesheetParts.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { Avatar, Dialog, btn, cardCls, textareaCls } from '../../../components/common/kit.jsx';
import { springs } from '../../../lib/motion.js';

const cn = (...c) => c.filter(Boolean).join(' ');
const DAY = 86400000;

// ----------------------------------------------------------------- vocabulary
/** The one rating scale used everywhere on these screens */
export const RATING_SCALE = [
  { value: 1, label: 'Needs improvement' },
  { value: 2, label: 'Below expectations' },
  { value: 3, label: 'Meets expectations' },
  { value: 4, label: 'Exceeds expectations' },
  { value: 5, label: 'Outstanding' }
];
export const ratingLabel = (r) => (r == null ? 'Not rated' : RATING_SCALE[Math.min(5, Math.max(1, Math.round(r))) - 1].label);
/** State colour for a rating (always shown with its label) */
export const ratingState = (r) => (r == null ? 'neutral' : r >= 3.5 ? 'good' : r >= 2.5 ? 'warning' : 'critical');
export const fmtScore = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(2));
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Weighted average of the rated KPIs; null when nothing is rated yet */
export function weightedScore(kpis, ratingOf) {
  let sum = 0;
  let weight = 0;
  for (const k of kpis || []) {
    const r = ratingOf(k);
    if (r == null) continue;
    sum += r * (k.weightage || 0);
    weight += k.weightage || 0;
  }
  return weight > 0 ? Math.round((sum / weight) * 100) / 100 : null;
}

/** Whole days until a date (negative once it has passed) */
export const daysUntil = (d) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / DAY) : null);
export const countdownText = (d) => {
  const n = daysUntil(d);
  if (n == null) return 'No deadline';
  if (new Date(d).getTime() < Date.now()) return `Closed ${fmtDate(d)}`;
  if (n <= 0) return 'Due today';
  return `${n} day${n === 1 ? '' : 's'} left`;
};

/** Legacy 'Self_Review' means the same as 'Active': waiting for the self-review */
const STAGE_OF = { Active: 0, Self_Review: 0, Manager_Review: 1, Ready_For_Finalization: 2, Finalized: 4 };
export const stageIndex = (status) => STAGE_OF[status] ?? 0;
export const STAGE_LABEL = {
  Active: 'Self-review',
  Self_Review: 'Self-review',
  Manager_Review: 'Manager review',
  Ready_For_Finalization: 'Finalization',
  Finalized: 'Done',
  Cancelled: 'Cancelled'
};
export const periodLabel = (c) => (c ? [c.periodQuarter && c.periodQuarter !== 'None' ? c.periodQuarter : null, c.periodYear].filter(Boolean).join(' ') : '—');

// ----------------------------------------------------------------- inputs
/**
 * 1–5 picker with the scale words under each number. No default: `value` stays null until chosen.
 * `optional` lets the selected value be clicked again to clear it.
 */
export function RatingInput({ value, onChange, disabled, label, optional = false }) {
  const reduce = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={label} aria-required={!optional} className="grid grid-cols-5 gap-1.5">
      {RATING_SCALE.map((o) => {
        const on = value === o.value;
        return (
          <motion.button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            whileTap={reduce || disabled ? undefined : { scale: 0.96 }}
            transition={springs.snappy}
            onClick={() => onChange(on && optional ? null : o.value)}
            className={cn(
              'flex min-h-[3.25rem] flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:cursor-not-allowed',
              on
                ? 'border-[#00C471] bg-[#00C471] text-white shadow-sm'
                : 'cursor-pointer border-slate-200 bg-white text-slate-700 hover:border-[#00C471]/60 hover:bg-emerald-50/60 disabled:opacity-60 disabled:hover:bg-white dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200 dark:hover:bg-[#13221B]'
            )}
          >
            <span className="text-sm font-bold tabular-nums">{o.value}</span>
            <span className={cn('hidden text-[10px] leading-tight sm:block', on ? 'text-white/90' : 'text-slate-500 dark:text-slate-400')}>{o.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

// ----------------------------------------------------------------- stage stepper
/** Self-review, Manager review, Finalization, Done, with the date each happened or is due */
export function StageStepper({ review }) {
  const cycle = review?.cycleId || {};
  const current = stageIndex(review?.status);
  const fin = review?.finalAppraisal;
  const steps = [
    { label: 'Self-review', date: review?.selfReview?.submittedAt, due: cycle.selfReviewDeadline },
    { label: 'Manager review', date: review?.managerReview?.submittedAt, due: cycle.managerReviewDeadline },
    { label: 'Finalization', date: fin?.finalizedAt, dueText: 'Set by HR' },
    { label: 'Done', date: fin?.finalizedAt, dueText: 'Result shared with you' }
  ];
  return (
    <ol className={cn(cardCls, 'grid gap-4 p-4 sm:grid-cols-4 sm:gap-2')} aria-label="Review stages">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s.label} className="relative flex items-start gap-3 sm:flex-col sm:items-center sm:text-center" aria-current={active ? 'step' : undefined}>
            {i < steps.length - 1 && (
              <span className={cn('absolute left-[calc(50%+1.25rem)] right-[calc(-50%+1.25rem)] top-4 hidden h-0.5 rounded-full sm:block', done ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} aria-hidden="true" />
            )}
            <span
              className={cn(
                'grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold',
                done && 'border-[#00C471] bg-[#00C471] text-white',
                active && 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300',
                !done && !active && 'border-slate-200 bg-white text-slate-400 dark:border-[#1A3125] dark:bg-[#0A110D]'
              )}
            >
              {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn('text-sm font-semibold', done || active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400')}>{s.label}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {done && s.date ? `Done ${fmtDate(s.date)}` : s.due ? `Due ${fmtDate(s.due)}` : s.dueText}
              </p>
              {active && <span className="mt-1 inline-block"><StatusPill status="warning">In progress</StatusPill></span>}
              {done && <span className="sr-only">Completed</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ----------------------------------------------------------------- result card
/** Headline result of a finalized review. `children` adds review-specific detail (manager notes). */
export function ResultCard({ review, children, title = 'Final result' }) {
  const fin = review?.finalAppraisal || {};
  const state = ratingState(fin.finalRating);
  return (
    <section className={cn(cardCls, 'overflow-hidden')}>
      <div className="grid gap-5 p-5 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center justify-center rounded-xl bg-emerald-50/70 px-8 py-5 text-center dark:bg-[#0A110D]">
          <Award className="h-5 w-5 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{title}</p>
          <p className="text-4xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
            {fin.finalRating ?? '—'}
            <span className="text-lg font-semibold text-slate-400"> / 5</span>
          </p>
          <span className="mt-1"><StatusPill status={state}>{ratingLabel(fin.finalRating)}</StatusPill></span>
        </div>
        <div className="min-w-0 space-y-3">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Final score</dt>
              <dd className="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{fmtScore(fin.finalScore)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Approved raise</dt>
              <dd className="flex items-center gap-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                <TrendingUp className="h-4 w-4 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
                {fin.approvedIncrementPercent == null ? '—' : `${fin.approvedIncrementPercent}%`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Finalized</dt>
              <dd className="text-sm font-medium text-slate-900 dark:text-white">{fmtDate(fin.finalizedAt)}</dd>
              {fin.finalizedBy?.name && <dd className="text-xs text-slate-500 dark:text-slate-400">by {fin.finalizedBy.name}</dd>}
            </div>
          </dl>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            HR applies this raise in payroll. Recording it here does not change your salary on its own.
          </p>
          {fin.finalComments && (
            <blockquote className="border-l-2 border-[#00C471] pl-3 text-sm text-slate-700 dark:text-slate-200">{fin.finalComments}</blockquote>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}

// ----------------------------------------------------------------- self vs manager
export function SelfVsManagerChart({ kpis }) {
  const t = useChartTheme();
  const rows = (kpis || []).map((k) => ({
    name: k.title.length > 16 ? `${k.title.slice(0, 15)}…` : k.title,
    fullLabel: k.title,
    self: k.selfRating ?? null,
    manager: k.managerRating ?? null
  }));
  const legend = [
    { label: 'My rating', color: t.series[0] },
    { label: "Manager's rating", color: t.series[1] }
  ];
  return (
    <ChartCard title="My rating vs my manager's, per KPI" subtitle="Where the bars differ, you and your manager saw that KPI differently." footer={rows.length ? <ChartLegend items={legend} /> : null}>
      {rows.length ? (
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="name" tick={t.tick} axisLine={false} tickLine={false} interval={0} />
              <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={t.tick} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => (v == null ? '—' : `${v} · ${ratingLabel(v)}`)} />} />
              <Bar dataKey="self" name="My rating" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="manager" name="Manager's rating" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <ChartEmpty>This review has no KPIs to compare.</ChartEmpty>
      )}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- history
/** Final rating per finalized cycle (chart, oldest first) plus the same rows in a table */
export function PerformanceHistory({ employeeId, showLatest = false, emptyText = 'No finalized appraisals yet. Each finalized review adds a point here.' }) {
  const t = useChartTheme();
  const { data: res, isLoading, error } = useGetEmployeePerformanceHistoryQuery(employeeId, { skip: !employeeId });
  const history = useMemo(() => res?.data || [], [res]);
  const points = useMemo(
    () =>
      [...history].reverse().map((r) => ({
        name: periodLabel(r.cycleId),
        fullLabel: r.cycleId?.title || periodLabel(r.cycleId),
        rating: r.finalAppraisal?.finalRating ?? null
      })),
    [history]
  );

  if (!employeeId) return null;
  if (isLoading) return <div className={cn(cardCls, 'h-64 animate-pulse')} aria-label="Loading history" />;
  if (error) {
    return <ChartCard title="Appraisal history"><ChartEmpty>{error?.data?.message || 'Could not load appraisal history.'}</ChartEmpty></ChartCard>;
  }

  return (
    <div className="space-y-4">
      {showLatest && history[0] && <ResultCard review={history[0]} title={`Latest result · ${history[0].cycleId?.title || ''}`} />}
      <ChartCard title="Final rating over time" subtitle="The rating HR signed off for each finalized cycle, on the 1–5 scale.">
        {points.length ? (
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={points} margin={{ top: 8, right: 16, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={t.grid} />
                <XAxis dataKey="name" tick={t.tick} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={t.tick} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip format={(v) => (v == null ? '—' : `${v} / 5 · ${ratingLabel(v)}`)} />} />
                <Line type="monotone" dataKey="rating" name="Final rating" stroke={t.series[0]} strokeWidth={2} dot={{ r: 4, fill: t.series[0] }} activeDot={{ r: 6 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <ChartEmpty>{emptyText}</ChartEmpty>
        )}
      </ChartCard>
      {history.length > 0 && (
        <section className={cn(cardCls, 'overflow-hidden')}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <caption className="sr-only">Appraisal history</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">Cycle</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Role at the time</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Final rating</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Score</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Approved raise</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Finalized</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {history.map((r) => {
                  const fin = r.finalAppraisal || {};
                  return (
                    <tr key={r._id} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B]">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900 dark:text-white">{r.cycleId?.title || '—'}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{periodLabel(r.cycleId)}</p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{r.designationId?.title || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="mr-2 font-semibold tabular-nums text-slate-900 dark:text-white">{fin.finalRating ?? '—'}</span>
                        <StatusPill status={ratingState(fin.finalRating)}>{ratingLabel(fin.finalRating)}</StatusPill>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{fmtScore(fin.finalScore)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{fmtPct(fin.approvedIncrementPercent)}</td>
                      <td className="px-4 py-2.5 text-right text-slate-500 dark:text-slate-400">{fmtDate(fin.finalizedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

// ----------------------------------------------------------------- peer feedback received
/** Anonymous feedback colleagues gave on my review: rating and comment only */
export function PeerFeedbackReceived({ feedbacks }) {
  const all = feedbacks || [];
  const given = all.filter((f) => f.submitted);
  const avg = given.length ? given.reduce((s, f) => s + (f.rating || 0), 0) / given.length : null;
  return (
    <ChartCard
      title="Peer feedback on my review"
      subtitle={all.length ? `${given.length} of ${all.length} colleagues have answered. Names are hidden from you.` : 'Nobody has been asked for feedback on this review.'}
      actions={avg != null && (
        <div className="text-right">
          <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{avg.toFixed(1)}<span className="text-sm text-slate-400"> / 5</span></p>
          <StatusPill status={ratingState(avg)}>Average: {ratingLabel(avg)}</StatusPill>
        </div>
      )}
      bodyClass="px-5 pb-5"
    >
      {given.length ? (
        <ul className="space-y-2">
          {given.map((f, i) => (
            <li key={f._id || i} className="rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"><Users className="h-3.5 w-3.5" aria-hidden="true" />Colleague {i + 1}</span>
                <StatusPill status={ratingState(f.rating)}>{f.rating} · {ratingLabel(f.rating)}</StatusPill>
              </div>
              {f.comments && <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">{f.comments}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <ChartEmpty>{all.length ? 'No answers yet. They will show here as colleagues respond.' : 'Your manager or HR can ask colleagues for feedback on your review.'}</ChartEmpty>
      )}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- peer feedback inbox
function GiveFeedbackDialog({ request, onClose }) {
  const [rating, setRating] = useState(null);
  const [comments, setComments] = useState('');
  const [submit, { isLoading }] = useSubmitPeerFeedbackMutation();
  const len = comments.trim().length;
  const valid = rating != null && len >= 5 && len <= 1000;

  const send = async () => {
    if (!valid) return;
    try {
      await submit({ requestId: request.requestId, rating, comments: comments.trim() }).unwrap();
      toast.success(`Feedback for ${request.subject?.name || 'your colleague'} sent`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not send feedback');
    }
  };

  return (
    <Dialog
      open={!!request}
      onClose={onClose}
      busy={isLoading}
      icon={MessageSquareQuote}
      title="Give feedback"
      subtitle={request ? `${request.subject?.name || 'Colleague'} · ${request.cycle?.title || ''}` : null}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="button" className={btn.primary} onClick={send} disabled={!valid || isLoading}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />{isLoading ? 'Sending' : 'Send feedback'}
          </button>
        </>
      }
    >
      {request && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#0A110D]">
            <Avatar name={request.subject?.name} src={request.subject?.avatar} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{request.subject?.name || 'Colleague'}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{[request.designation, request.department, request.subject?.employeeCode].filter(Boolean).join(' · ')}</p>
            </div>
            <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">Due {fmtDate(request.dueDate)}</span>
          </div>
          <p className="flex items-start gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/60 px-3 py-2 text-xs text-slate-700 dark:border-[#00C471]/20 dark:bg-[#00C471]/5 dark:text-slate-200">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
            Your colleague sees your rating and comment but not your name. Their manager and HR can see who wrote it. You cannot change it after sending.
          </p>
          <div className="space-y-2">
            <p id="peer-rating-label" className="text-xs font-semibold text-slate-700 dark:text-slate-200">Overall rating <span className="font-normal text-slate-400">(required)</span></p>
            <RatingInput value={rating} onChange={setRating} label="Overall rating, 1 to 5" />
            <p className="text-xs text-slate-500 dark:text-slate-400">{rating ? `${rating} · ${ratingLabel(rating)}` : 'Pick a number from 1 (needs improvement) to 5 (outstanding).'}</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="peer-comments" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Comment <span className="font-normal text-slate-400">(5 to 1000 characters)</span></label>
            <textarea
              id="peer-comments"
              rows={6}
              maxLength={1000}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="What does this colleague do well, and what could they do better? Concrete examples help most."
              className={textareaCls}
            />
            <p className={cn('text-right text-xs tabular-nums', len > 0 && len < 5 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
              {len > 0 && len < 5 ? 'At least 5 characters · ' : ''}{len} / 1000
            </p>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Requests where I am the peer: pending and submitted, with a dialog to answer */
export function PeerInbox() {
  const { data: res, isLoading, error } = useGetMyPeerRequestsQuery();
  const [tab, setTab] = useState('pending');
  const [active, setActive] = useState(null);
  const all = res?.data || [];
  const pending = all.filter((r) => !r.submitted);
  const done = all.filter((r) => r.submitted);
  const rows = tab === 'pending' ? pending : done;

  return (
    <section className={cn(cardCls, 'p-5')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><Inbox className="h-4 w-4 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />Feedback colleagues asked me for</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Your answers are confidential: the colleague sees the rating and comment, not your name.</p>
        </div>
        <div className={tabBarCls} role="tablist" aria-label="Peer requests">
          <button type="button" role="tab" aria-selected={tab === 'pending'} className={tabCls(tab === 'pending')} onClick={() => setTab('pending')}>Pending ({pending.length})</button>
          <button type="button" role="tab" aria-selected={tab === 'done'} className={tabCls(tab === 'done')} onClick={() => setTab('done')}>Submitted ({done.length})</button>
        </div>
      </div>

      <div className="mt-4">
        {isLoading ? (
          <div className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-[#0A110D]" aria-label="Loading requests" />
        ) : error ? (
          <ChartEmpty>{error?.data?.message || 'Could not load your feedback requests.'}</ChartEmpty>
        ) : rows.length === 0 ? (
          <ChartEmpty>{tab === 'pending' ? 'Nothing waiting for you. Requests appear here when a colleague, their manager or HR asks for your view.' : 'You have not sent any peer feedback yet.'}</ChartEmpty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((r) => {
              const late = !r.submitted && r.dueDate && new Date(r.dueDate).getTime() < Date.now();
              return (
                <li key={r.requestId} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={r.subject?.name} src={r.subject?.avatar} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{r.subject?.name || 'Colleague'}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[r.designation, r.department].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 sm:w-48">
                    <p className="truncate text-slate-700 dark:text-slate-200">{r.cycle?.title || '—'}</p>
                    <p className="flex items-center gap-1"><CalendarClock className="h-3 w-3" aria-hidden="true" />{r.submitted ? `Sent ${fmtDate(r.submittedAt)}` : `Due ${fmtDate(r.dueDate)}`}</p>
                  </div>
                  <div className="flex items-center gap-2 sm:w-52 sm:justify-end">
                    {r.submitted ? (
                      <StatusPill status={ratingState(r.rating)}>{r.rating} · {ratingLabel(r.rating)}</StatusPill>
                    ) : r.canSubmit ? (
                      <>
                        {late && <StatusPill status="critical">Past due</StatusPill>}
                        <button type="button" className={tintBtn.emerald} onClick={() => setActive(r)}>
                          <MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" />Give feedback
                        </button>
                      </>
                    ) : (
                      <StatusPill status="neutral" icon={Lock}>{r.cycle?.status === 'Active' ? 'Review already finalized' : 'Cycle closed'}</StatusPill>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <GiveFeedbackDialog request={active} onClose={() => setActive(null)} />
    </section>
  );
}

// ----------------------------------------------------------------- explainer
export function ScoringExplainer() {
  return (
    <Explainer title="How scoring works">
      <p>Each KPI on your review has a weight, and the weights add up to 100%. You rate every KPI from 1 (needs improvement) to 5 (outstanding).</p>
      <p>Your self score is the weighted average of those ratings: a KPI worth 40% counts four times as much as one worth 10%. Your manager rates the same KPIs, which gives the manager score.</p>
      <p>Goals are optional and rated the same way, but they do not change the score. Peer feedback is advice for your manager and does not change the score either.</p>
      <p>HR then sets the final rating and, if there is one, the approved raise. The raise is applied by HR in payroll; finalizing a review does not change your salary on its own.</p>
    </Explainer>
  );
}
