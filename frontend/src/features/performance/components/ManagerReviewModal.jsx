/**
 * @file ManagerReviewModal.jsx
 * @description Manager's scoring of one review: rate every KPI (required) and each goal (optional)
 * next to the employee's own rating, write strengths and improvements, and recommend a raise.
 * Props: { isOpen, onClose, review }.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Star, TrendingUp, Send, Loader2, Quote } from 'lucide-react';
import { toast } from 'sonner';
import { useSubmitManagerReviewMutation } from '../performanceApi.js';
import { Dialog, Avatar, btn, inputCls, textareaCls, cardCls } from '../../../components/common/kit.jsx';
import { Meter } from '../../projects/components/reportKit.jsx';
import { RatingInput, RatingStars, weightedScore, fmtScore, fmtDate } from './reviewKit.jsx';

const pickRatings = (items = []) => Object.fromEntries(items.filter((i) => i.managerRating != null).map((i) => [i._id, i.managerRating]));
const pickComments = (items = []) => Object.fromEntries(items.map((i) => [i._id, i.managerComments || '']));

function SelfNote({ rating, comment }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-[#0A110D]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-600 dark:text-slate-300">Employee's rating</span>
        <RatingStars value={rating ?? null} />
      </div>
      {comment && <p className="mt-1 text-slate-600 dark:text-slate-300">{comment}</p>}
    </div>
  );
}

export const ManagerReviewModal = ({ isOpen, onClose, review }) => {
  const [submitManagerReview, { isLoading }] = useSubmitManagerReviewMutation();
  const [kpiR, setKpiR] = useState({});
  const [kpiC, setKpiC] = useState({});
  const [goalR, setGoalR] = useState({});
  const [goalC, setGoalC] = useState({});
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [increment, setIncrement] = useState(0);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!review || !isOpen) return;
    setKpiR(pickRatings(review.kpis));
    setKpiC(pickComments(review.kpis));
    setGoalR(pickRatings(review.goals));
    setGoalC(pickComments(review.goals));
    setStrengths(review.managerReview?.strengths || '');
    setImprovements(review.managerReview?.improvements || '');
    setIncrement(review.managerReview?.recommendedIncrementPercent ?? 0);
    setNotes(review.managerReview?.recommendationNotes || '');
  }, [review, isOpen]);

  const kpis = useMemo(() => review?.kpis || [], [review]);
  const goals = review?.goals || [];
  const liveScore = useMemo(() => weightedScore(kpis, kpiR), [kpis, kpiR]);
  const ratedCount = kpis.filter((k) => kpiR[k._id] != null).length;
  const allRated = kpis.length > 0 && ratedCount === kpis.length;
  const incNum = Number(increment);
  const incValid = increment !== '' && incNum >= 0 && incNum <= 100;

  if (!review) return null;
  const emp = review.employeeId;
  const selfScore = review.selfReview?.calculatedScore;

  const handleSubmit = async () => {
    if (!allRated || !incValid) return;
    try {
      await submitManagerReview({
        id: review._id,
        kpiRatings: kpis.map((k) => ({ kpiId: k._id, rating: kpiR[k._id], comments: kpiC[k._id] || '' })),
        goalRatings: goals.filter((g) => goalR[g._id] != null).map((g) => ({ goalId: g._id, rating: goalR[g._id], comments: goalC[g._id] || '' })),
        strengths,
        improvements,
        recommendedIncrementPercent: incNum,
        recommendationNotes: notes
      }).unwrap();
      toast.success(`Manager review submitted for ${emp?.name || 'employee'} (score ${fmtScore(liveScore)} / 5)`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not submit the manager review');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Star}
      width="max-w-4xl"
      height="h-[85vh]"
      title={`Manager review · ${emp?.name || 'Employee'}`}
      subtitle={`${emp?.employeeCode || ''} · ${review.designationId?.title || 'No designation'} · ${review.cycleId?.title || ''}${review.cycleId?.managerReviewDeadline ? ` · due ${fmtDate(review.cycleId.managerReviewDeadline)}` : ''}`}
      footer={
        <>
          <span className="me-auto text-xs text-slate-500 dark:text-slate-400">
            {allRated ? 'All KPIs rated.' : `${ratedCount} of ${kpis.length} KPIs rated. Rate every KPI to submit.`}
          </span>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="button" onClick={handleSubmit} disabled={isLoading || !allRated || !incValid} className={btn.primary}>
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Submit manager review
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {/* Scores side by side */}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr]">
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500 dark:text-slate-400">Employee's self score</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{fmtScore(selfScore)}<span className="text-sm font-medium text-slate-400"> / 5</span></p>
          </div>
          <div className={`${cardCls} p-4`}>
            <p className="text-xs text-slate-500 dark:text-slate-400">Your score so far</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white" aria-live="polite">{fmtScore(liveScore)}<span className="text-sm font-medium text-slate-400"> / 5</span></p>
            {liveScore != null && selfScore != null && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {liveScore === selfScore ? 'Same as the self score' : `${Math.abs(liveScore - selfScore).toFixed(2)} ${liveScore > selfScore ? 'above' : 'below'} the self score`}
              </p>
            )}
          </div>
          <div className={`${cardCls} space-y-2 p-4`}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">KPIs rated</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{ratedCount} / {kpis.length}</span>
            </div>
            <Meter value={ratedCount} max={kpis.length || 1} status={allRated ? 'good' : 'warning'} label="KPIs rated" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Your score is the weighted average of your KPI ratings, using each KPI's weight.</p>
          </div>
        </div>

        {/* Employee summary */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-500/30 dark:bg-sky-500/5">
          <div className="flex items-center gap-3">
            <Avatar name={emp?.name} src={emp?.avatar} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{emp?.name}'s self-review summary</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{review.selfReview?.submittedAt ? `Submitted ${fmtDate(review.selfReview.submittedAt)}` : 'Not submitted yet'}</p>
            </div>
          </div>
          <p className="mt-2 flex gap-2 text-sm text-slate-700 dark:text-slate-200">
            <Quote className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            {review.selfReview?.overallSummary || 'The employee did not write a summary.'}
          </p>
        </div>

        {/* KPIs */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">KPIs ({kpis.length}) · rating required</h3>
          {kpis.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">This review has no KPIs, so it cannot be scored. Ask HR to add a KPI template for this designation.</p>}
          {kpis.map((k, idx) => (
            <article key={k._id} className={`${cardCls} space-y-3 p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{idx + 1}. {k.title}</h4>
                  {k.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{k.description}</p>}
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300"><span className="font-semibold">Target:</span> {k.targetCriteria}</p>
                </div>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Weight {k.weightage}%</span>
              </div>
              <SelfNote rating={k.selfRating} comment={k.selfComments} />
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Your rating <span className="text-rose-600 dark:text-rose-400">*</span></span>
                <RatingInput label={`Your rating for ${k.title}`} value={kpiR[k._id]} onChange={(v) => setKpiR((r) => ({ ...r, [k._id]: v }))} />
              </div>
              <div className="space-y-1">
                <label htmlFor={`kpi-c-${k._id}`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Your comment <span className="font-normal text-slate-400">(optional)</span></label>
                <input id={`kpi-c-${k._id}`} maxLength={1000} value={kpiC[k._id] || ''} onChange={(e) => setKpiC((c) => ({ ...c, [k._id]: e.target.value }))} className={inputCls} />
              </div>
            </article>
          ))}
        </section>

        {/* Goals */}
        {goals.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personal goals ({goals.length}) · rating optional</h3>
            {goals.map((g) => (
              <article key={g._id} className={`${cardCls} space-y-3 p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{g.title}</h4>
                    {g.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{g.description}</p>}
                    {(g.targetValue || g.metricUnit) && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300"><span className="font-semibold">Target:</span> {g.targetValue} {g.metricUnit}</p>}
                  </div>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Weight {g.weightage || 0}%</span>
                </div>
                <SelfNote rating={g.selfRating} comment={g.selfComments} />
                <div className="flex flex-wrap items-center gap-2">
                  <RatingInput label={`Your rating for ${g.title}`} value={goalR[g._id]} onChange={(v) => setGoalR((r) => ({ ...r, [g._id]: v }))} />
                  {goalR[g._id] != null && (
                    <button type="button" onClick={() => setGoalR(({ [g._id]: _drop, ...rest }) => rest)} className={btn.ghost}>Clear</button>
                  )}
                </div>
                <div className="space-y-1">
                  <label htmlFor={`goal-c-${g._id}`} className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Your comment <span className="font-normal text-slate-400">(optional)</span></label>
                  <input id={`goal-c-${g._id}`} maxLength={1000} value={goalC[g._id] || ''} onChange={(e) => setGoalC((c) => ({ ...c, [g._id]: e.target.value }))} className={inputCls} />
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Narrative */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="mr-strengths" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Strengths</label>
            <textarea id="mr-strengths" rows={4} maxLength={2000} value={strengths} onChange={(e) => setStrengths(e.target.value)} placeholder="What went well this period" className={textareaCls} />
          </div>
          <div className="space-y-1">
            <label htmlFor="mr-improve" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Areas to improve</label>
            <textarea id="mr-improve" rows={4} maxLength={2000} value={improvements} onChange={(e) => setImprovements(e.target.value)} placeholder="What to work on next period" className={textareaCls} />
          </div>
        </section>

        {/* Recommendation */}
        <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-[#00C471]/25 dark:bg-[#00C471]/5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <TrendingUp className="h-4 w-4 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" /> Raise recommendation
          </h3>
          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <div className="space-y-1">
              <label htmlFor="mr-inc" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Recommended increment (%)</label>
              <input id="mr-inc" type="number" min="0" max="100" step="0.5" value={increment} onChange={(e) => setIncrement(e.target.value)} className={inputCls} aria-invalid={!incValid} />
              {!incValid && <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">Enter a number from 0 to 100.</p>}
            </div>
            <div className="space-y-1">
              <label htmlFor="mr-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">Notes for HR <span className="font-normal text-slate-400">(optional)</span></label>
              <input id="mr-notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why this raise" className={inputCls} />
            </div>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">This is a recommendation only. HR approves the final raise when finalizing the review.</p>
        </section>
      </div>
    </Dialog>
  );
};
