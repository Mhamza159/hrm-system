/**
 * @file ReviewDetailModal.jsx
 * @description Read-only view of one review in tabs: overview (stage, scores, final decision), KPIs
 * (self vs manager), goals, peer feedback and the employee's rating history across cycles.
 * Props: { isOpen, onClose, review, onOpenManagerReview, onOpenFinalize, onOpenPeerFeedback }.
 */

import React, { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Award, Star, MessageSquare, BarChart3, Table2, ShieldCheck, Quote } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Can } from '../../../components/common/Can.jsx';
import { selectCurrentUser } from '../../auth/authSlice.js';
import { useGetEmployeePerformanceHistoryQuery } from '../performanceApi.js';
import { Dialog, Avatar, btn, cardCls } from '../../../components/common/kit.jsx';
import { useChartTheme, ChartEmpty, StatusPill } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { ChartTooltip, ViewToggle } from '../../projects/components/timesheetParts.jsx';
import { STAGE, stageOf, StagePill, StageStepper, RatingStars, KpiCompareBars, fmtScore, fmtDate, RATING_LABELS } from './reviewKit.jsx';

const TABS = [
  ['overview', 'Overview'],
  ['kpis', 'KPIs'],
  ['goals', 'Goals'],
  ['peers', 'Peer feedback'],
  ['history', 'History']
];
const cycleLabel = (c) => (c ? `${c.periodType === 'quarterly' && c.periodQuarter && c.periodQuarter !== 'None' ? `${c.periodQuarter} ` : ''}${c.periodYear || ''}`.trim() || c.title : '—');

function Stat({ label, value, hint }) {
  return (
    <div className={`${cardCls} p-3.5`}>
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

const thCls = 'px-3 py-2 text-left text-xs font-semibold text-slate-600 dark:text-slate-300';
const tdCls = 'px-3 py-2 align-top text-slate-700 dark:text-slate-200';

function HistoryTab({ employeeId }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const { data, isLoading, isError } = useGetEmployeePerformanceHistoryQuery(employeeId, { skip: !employeeId });
  const rows = data?.data || [];
  if (isLoading) return <div className="h-48 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0A110D]" />;
  if (isError) return <ChartEmpty>History could not be loaded. Try again later.</ChartEmpty>;
  const points = [...rows].reverse().map((r) => ({ name: cycleLabel(r.cycleId), fullLabel: r.cycleId?.title, rating: r.finalAppraisal?.finalRating ?? null }));
  return (
    <div className="space-y-4">
      <section className={`${cardCls} p-4`}>
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Final rating by cycle</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Only finalized reviews count, oldest on the left.</p>
          </div>
          <ViewToggle asTable={asTable} onChange={setAsTable} icons={[BarChart3, Table2]} />
        </div>
        {points.length === 0 ? (
          <ChartEmpty>No finalized reviews yet. The line fills in after each cycle is signed off.</ChartEmpty>
        ) : asTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100 dark:border-[#1A3125]"><th className={thCls}>Cycle</th><th className={thCls}>Final rating</th></tr></thead>
              <tbody>{points.map((p, i) => <tr key={i} className="border-b border-slate-50 dark:border-[#13221B]"><td className={tdCls}>{p.fullLabel || p.name}</td><td className={tdCls}>{p.rating ?? '—'}</td></tr>)}</tbody>
            </table>
          </div>
        ) : (
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={points} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={t.tick} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={t.tick} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip format={(v) => (v == null ? '—' : `${v} · ${RATING_LABELS[v] || ''}`)} />} />
                <Line type="monotone" dataKey="rating" name="Final rating" stroke={t.series[0]} strokeWidth={2} dot={{ r: 4, fill: t.series[0] }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r._id} className={`${cardCls} flex flex-wrap items-center justify-between gap-3 p-3`}>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{r.cycleId?.title || 'Cycle'}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{r.designationId?.title || '—'} · {r.departmentId?.name || '—'} · finalized {fmtDate(r.finalAppraisal?.finalizedAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <RatingStars value={r.finalAppraisal?.finalRating ?? null} />
                <span className="text-xs text-slate-600 dark:text-slate-300">Raise {r.finalAppraisal?.approvedIncrementPercent ?? 0}%</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const ReviewDetailModal = ({ isOpen, onClose, review, onOpenManagerReview, onOpenFinalize, onOpenPeerFeedback }) => {
  const [tab, setTab] = useState('overview');
  const [kpiTable, setKpiTable] = useState(false);
  const user = useSelector(selectCurrentUser);
  useEffect(() => {
    if (isOpen) setTab('overview');
  }, [isOpen, review?._id]);

  if (!review) return null;
  const emp = review.employeeId;
  const stage = stageOf(review.status);
  const isOwn = idEq(emp?._id, user?.employeeId?._id || user?.employeeId);
  const selfScore = review.selfReview?.calculatedScore;
  const mgrScore = review.managerReview?.calculatedScore;
  const fa = review.finalAppraisal || {};
  const kpis = review.kpis || [];
  const goals = review.goals || [];
  const peers = review.peerFeedbacks || [];
  const answered = peers.filter((p) => p.submitted && p.rating != null);
  const peerAvg = answered.length ? answered.reduce((s, p) => s + p.rating, 0) / answered.length : null;
  const go = (fn) => () => {
    onClose();
    fn?.(review);
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      width="max-w-4xl"
      height="h-[85vh]"
      title={emp?.name || 'Review'}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <StagePill status={review.status} />
          <span>{emp?.employeeCode} · {review.designationId?.title || 'No designation'} · {review.departmentId?.name || 'No department'} · {review.cycleId?.title}</span>
        </span>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={`${btn.quiet} me-auto`}>Close</button>
          {stage !== 'Finalized' && (
            <Can perform="performance.peer.manage">
              <button type="button" onClick={go(onOpenPeerFeedback)} className={tintBtn.sky}><MessageSquare className="h-4 w-4" aria-hidden="true" /> Request peer feedback</button>
            </Can>
          )}
          {stage === 'Manager_Review' && (
            <Can perform="performance.review.submit">
              <button type="button" onClick={go(onOpenManagerReview)} disabled={isOwn} title={isOwn ? 'You cannot review your own appraisal' : undefined} className={tintBtn.amber}><Star className="h-4 w-4" aria-hidden="true" /> Review</button>
            </Can>
          )}
          {stage === 'Ready_For_Finalization' && (
            <Can perform="performance.review.finalize">
              <button type="button" onClick={go(onOpenFinalize)} disabled={isOwn} title={isOwn ? 'You cannot finalize your own appraisal' : undefined} className={btn.primary}><Award className="h-4 w-4" aria-hidden="true" /> Finalize</button>
            </Can>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Avatar name={emp?.name} src={emp?.avatar} size="lg" />
          <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
            <p>Manager: <span className="font-medium text-slate-700 dark:text-slate-200">{review.managerId?.name || 'Not set'}</span></p>
            <p>KPI template: <span className="font-medium text-slate-700 dark:text-slate-200">{review.templateId?.name || 'None'}</span></p>
          </div>
        </div>

        <div className={tabBarCls} role="tablist">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tabCls(tab === k)}>
              {l}
              {k === 'kpis' && ` (${kpis.length})`}
              {k === 'goals' && ` (${goals.length})`}
              {k === 'peers' && ` (${peers.length})`}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-5">
            <section className={`${cardCls} p-4`}>
              <StageStepper status={review.status} dates={[review.selfReview?.submittedAt, review.managerReview?.submittedAt, fa.finalizedAt, fa.finalizedAt]} />
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Self-review due {fmtDate(review.cycleId?.selfReviewDeadline)} · manager review due {fmtDate(review.cycleId?.managerReviewDeadline)}. Now with: {STAGE[stage].who}.
              </p>
            </section>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Self score" value={`${fmtScore(selfScore)} / 5`} hint="Employee's weighted KPI score" />
              <Stat label="Manager score" value={`${fmtScore(mgrScore)} / 5`} hint="Manager's weighted KPI score" />
              <Stat label="Peer average" value={peerAvg != null ? `${peerAvg.toFixed(2)} / 5` : '—'} hint={`${answered.length} of ${peers.length} peers answered`} />
              <Stat label="Final rating" value={fa.finalRating ? `${fa.finalRating} / 5` : '—'} hint={fa.finalRating ? RATING_LABELS[fa.finalRating] : 'Set by HR at sign-off'} />
            </div>

            {review.selfReview?.overallSummary && (
              <section className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Employee's summary</h3>
                <p className="flex gap-2 text-sm text-slate-700 dark:text-slate-200"><Quote className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />{review.selfReview.overallSummary}</p>
              </section>
            )}

            {review.managerReview?.submitted && (
              <section className="grid gap-3 md:grid-cols-2">
                <div className={`${cardCls} p-4`}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Strengths</h3>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{review.managerReview.strengths || '—'}</p>
                </div>
                <div className={`${cardCls} p-4`}>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Areas to improve</h3>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{review.managerReview.improvements || '—'}</p>
                </div>
                <div className={`${cardCls} p-4 md:col-span-2`}>
                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    Recommended raise <span className="font-semibold">{review.managerReview.recommendedIncrementPercent ?? 0}%</span>
                    {review.managerReview.recommendationNotes && <span className="text-slate-500 dark:text-slate-400"> · {review.managerReview.recommendationNotes}</span>}
                  </p>
                </div>
              </section>
            )}

            {stage === 'Finalized' && (
              <section className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-[#00C471]/25 dark:bg-[#00C471]/5">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><ShieldCheck className="h-4 w-4 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" /> Final appraisal</h3>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700 dark:text-slate-200">
                  <RatingStars value={fa.finalRating ?? null} showLabel />
                  {fa.finalScore != null && <span>Final score <span className="font-semibold">{fmtScore(fa.finalScore)}</span></span>}
                  <span>Approved raise <span className="font-semibold">{fa.approvedIncrementPercent ?? 0}%</span></span>
                </div>
                {fa.finalComments && <p className="text-sm text-slate-700 dark:text-slate-200">{fa.finalComments}</p>}
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Finalized by {fa.finalizedBy?.name || 'HR'} on {fmtDate(fa.finalizedAt)}. The raise is applied by HR in payroll, not here.
                </p>
              </section>
            )}
          </div>
        )}

        {tab === 'kpis' && (
          <section className={`${cardCls} p-4`}>
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Self vs manager, per KPI</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Ratings on the 1–5 scale. Gaps show where the two views differ.</p>
              </div>
              <ViewToggle asTable={kpiTable} onChange={setKpiTable} icons={[BarChart3, Table2]} />
            </div>
            {kpis.length === 0 ? (
              <ChartEmpty>This review has no KPIs because no active template matched the designation at launch.</ChartEmpty>
            ) : kpiTable ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b border-slate-100 dark:border-[#1A3125]"><th className={thCls}>KPI</th><th className={thCls}>Weight</th><th className={thCls}>Self</th><th className={thCls}>Manager</th><th className={thCls}>Comments</th></tr></thead>
                  <tbody>
                    {kpis.map((k) => (
                      <tr key={k._id} className="border-b border-slate-50 dark:border-[#13221B]">
                        <td className={tdCls}><p className="font-medium">{k.title}</p><p className="text-xs text-slate-500 dark:text-slate-400">Target: {k.targetCriteria}</p></td>
                        <td className={tdCls}>{k.weightage}%</td>
                        <td className={tdCls}>{k.selfRating ?? '—'}</td>
                        <td className={tdCls}>{k.managerRating ?? '—'}</td>
                        <td className={`${tdCls} text-xs`}>
                          {k.selfComments && <p><span className="font-semibold">Self:</span> {k.selfComments}</p>}
                          {k.managerComments && <p><span className="font-semibold">Manager:</span> {k.managerComments}</p>}
                          {!k.selfComments && !k.managerComments && '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <KpiCompareBars rows={kpis.map((k) => ({ name: k.title, self: k.selfRating ?? null, manager: k.managerRating ?? null }))} />
            )}
          </section>
        )}

        {tab === 'goals' && (
          goals.length === 0 ? (
            <ChartEmpty>No personal goals were set for this review.</ChartEmpty>
          ) : (
            <ul className="space-y-2">
              {goals.map((g) => (
                <li key={g._id} className={`${cardCls} space-y-2 p-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{g.title}</p>
                      {g.description && <p className="text-xs text-slate-500 dark:text-slate-400">{g.description}</p>}
                    </div>
                    <span className="text-xs text-slate-600 dark:text-slate-300">Target {g.targetValue || '—'} {g.metricUnit} · weight {g.weightage || 0}%</span>
                  </div>
                  <div className="grid gap-2 text-xs sm:grid-cols-2">
                    <div><span className="font-semibold text-slate-600 dark:text-slate-300">Self: </span><RatingStars value={g.selfRating ?? null} />{g.selfComments && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{g.selfComments}</p>}</div>
                    <div><span className="font-semibold text-slate-600 dark:text-slate-300">Manager: </span><RatingStars value={g.managerRating ?? null} />{g.managerComments && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{g.managerComments}</p>}</div>
                  </div>
                </li>
              ))}
            </ul>
          )
        )}

        {tab === 'peers' && (
          <div className="space-y-3">
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Peer average <span className="font-semibold">{peerAvg != null ? `${peerAvg.toFixed(2)} / 5` : '—'}</span> from {answered.length} of {peers.length} answers. Names are visible to managers and HR only.
            </p>
            {peers.length === 0 ? (
              <ChartEmpty>No peer feedback has been requested for this review.</ChartEmpty>
            ) : (
              <ul className="space-y-2">
                {peers.map((p) => (
                  <li key={p._id} className={`${cardCls} space-y-2 p-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Avatar name={p.peerEmployeeId?.name || 'Peer'} src={p.peerEmployeeId?.avatar} size="sm" />
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{p.peerEmployeeId?.name || 'Anonymous peer'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{p.peerEmployeeId?.employeeCode || ''} · asked {fmtDate(p.requestedAt)}</p>
                        </div>
                      </div>
                      {p.submitted ? <RatingStars value={p.rating} /> : <StatusPill status="neutral">Waiting for answer</StatusPill>}
                    </div>
                    {p.comments && <p className="text-sm text-slate-700 dark:text-slate-200">{p.comments}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'history' && <HistoryTab employeeId={emp?._id} />}
      </div>
    </Dialog>
  );
};

function idEq(a, b) {
  return !!a && !!b && String(a) === String(b);
}
