/**
 * @file MyReviewPage.jsx
 * @description The employee's own appraisal: pick a cycle, follow the stage stepper, rate every KPI
 * (no pre-filled ratings), manage goals before submitting, then read the result, peer feedback,
 * the peer feedback inbox and the rating history.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useSelector } from 'react-redux';
import { Award, Target, Send, Gauge, UserCheck, Inbox, History, AlertCircle, Lock, ClipboardList, CalendarClock, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useGetReviewsQuery, useSubmitSelfReviewMutation, useGetMyPeerRequestsQuery, useGetEmployeePerformanceHistoryQuery } from '../performanceApi.js';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { GoalsEditor } from '../components/GoalsEditor.jsx';
import { KpiGrid, KpiTile, Section, StatusPill } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { btn, cardCls, inputCls, textareaCls, Progress } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import {
  RatingInput,
  StageStepper,
  ResultCard,
  SelfVsManagerChart,
  PerformanceHistory,
  PeerFeedbackReceived,
  PeerInbox,
  ScoringExplainer,
  weightedScore,
  ratingLabel,
  ratingState,
  fmtScore,
  fmtDate,
  countdownText,
  periodLabel,
  STAGE_LABEL
} from '../components/myReviewKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const idOf = (v) => (v && typeof v === 'object' ? v._id || v.id : v);
// Stable empty list: GoalsEditor resets its state whenever initialGoals changes identity
const NO_GOALS = [];
const isAwaitingSelf =(s) => s === 'Active' || s === 'Self_Review';

/** Newest cycle first (by start date, then by when the review was created) */
const byNewest = (a, b) =>
  new Date(b.cycleId?.startDate || b.createdAt || 0) - new Date(a.cycleId?.startDate || a.createdAt || 0);

export const MyReviewPage = () => {
  const enter = useSafeMotion();
  const authEmployeeId = useSelector((s) => idOf(s.auth?.user?.employeeId));
  const { data: res, isLoading, isFetching, error, refetch } = useGetReviewsQuery({ mine: true });
  const reviews = useMemo(() => [...(res?.data || [])].sort(byNewest), [res]);

  const [selectedId, setSelectedId] = useState(null);
  const [tab, setTab] = useState('review');
  const review = reviews.find((r) => r._id === selectedId) || reviews.find((r) => r.cycleId?.status === 'Active') || reviews[0];

  const myEmployeeId = idOf(review?.employeeId) || authEmployeeId;
  const { data: peerRes } = useGetMyPeerRequestsQuery();
  const { data: historyRes } = useGetEmployeePerformanceHistoryQuery(myEmployeeId, { skip: !myEmployeeId });
  const peerPending = (peerRes?.data || []).filter((r) => !r.submitted).length;
  const lastFinal = historyRes?.data?.[0]?.finalAppraisal?.finalRating ?? null;

  if (isLoading && !res) return <ScreenSkeleton variant="cards" />;
  if (error && !res) {
    return (
      <EmptyCard icon={AlertCircle} title="Could not load your review">
        {error?.data?.message || 'Something went wrong. Refresh to try again.'}
      </EmptyCard>
    );
  }

  const tabs = [
    ['review', 'My appraisal', ClipboardList],
    ['inbox', `Peer feedback inbox${peerPending ? ` (${peerPending})` : ''}`, Inbox],
    ['history', 'History', History]
  ];

  return (
    <motion.div className="space-y-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Award className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> My review
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Rate yourself on your KPIs, follow your review through each stage, and see your results.</p>
        </div>
        <div className="flex items-center gap-2">
          {reviews.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="whitespace-nowrap">Cycle</span>
              <Select className={cn(inputCls, 'h-9 w-56 text-xs')} value={review?._id || ''} onChange={(e) => setSelectedId(e.target.value)}>
                {reviews.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.cycleId?.title || 'Untitled cycle'} · {STAGE_LABEL[r.status] || r.status}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
        </div>
      </header>

      <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-5">
        <KpiTile icon={ClipboardList} label="Current stage" value={review ? STAGE_LABEL[review.status] || review.status : '—'} hint={review ? 'Where this review is right now.' : 'No review has been opened for you yet.'} tone="slate" />
        <SelfScoreTile review={review} />
        <KpiTile
          icon={UserCheck}
          label="Manager score"
          value={review?.managerReview?.submitted ? fmtScore(review.managerReview.calculatedScore) : '—'}
          hint={review?.managerReview?.submitted ? 'Weighted average of your manager’s KPI ratings.' : 'Shows once your manager submits their review.'}
          tone="blue"
          status={review?.managerReview?.submitted ? ratingState(review.managerReview.calculatedScore) : undefined}
          statusText={review?.managerReview?.submitted ? ratingLabel(review.managerReview.calculatedScore) : undefined}
        />
        <KpiTile icon={Inbox} label="Peer requests pending" value={peerPending} hint="Colleagues waiting for your feedback." tone="violet" status={peerPending ? 'warning' : undefined} statusText={peerPending ? 'Action needed' : undefined} />
        <KpiTile
          icon={Award}
          label="Last final rating"
          value={lastFinal == null ? '—' : `${lastFinal} / 5`}
          hint="From your most recent finalized cycle."
          tone="amber"
          status={lastFinal == null ? undefined : ratingState(lastFinal)}
          statusText={lastFinal == null ? undefined : ratingLabel(lastFinal)}
        />
      </KpiGrid>

      <div className={tabBarCls} role="tablist" aria-label="My review sections">
        {tabs.map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tabCls(tab === k)} onClick={() => setTab(k)}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'review' &&
        (review ? (
          <ReviewPanel key={review._id} review={review} />
        ) : (
          <EmptyCard icon={Target} title="No appraisal for you yet">
            When HR launches a review cycle that includes you, your review will appear here.
          </EmptyCard>
        ))}
      {tab === 'inbox' && <PeerInbox />}
      {tab === 'history' &&
        (myEmployeeId ? (
          <PerformanceHistory employeeId={myEmployeeId} />
        ) : (
          <EmptyCard icon={History} title="No history to show">Your account is not linked to an employee record.</EmptyCard>
        ))}

      <ScoringExplainer />
    </motion.div>
  );
};

function EmptyCard({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center dark:border-[#1A3125]">
      <Icon className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
      <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{children}</p>
    </div>
  );
}

function SelfScoreTile({ review }) {
  const submitted = review?.selfReview?.submitted;
  const score = submitted ? review.selfReview.calculatedScore : null;
  return (
    <KpiTile
      icon={Gauge}
      label="My self score"
      value={score == null ? '—' : fmtScore(score)}
      hint={submitted ? 'Weighted average of your submitted KPI ratings.' : 'Set when you submit. Until then, your live score shows under your KPIs.'}
      tone="emerald"
      status={score == null ? undefined : ratingState(score)}
      statusText={score == null ? undefined : ratingLabel(score)}
    />
  );
}

/** One review: header, stepper, self-review form or read-only view, result and peer feedback */
function ReviewPanel({ review }) {
  const cycle = review.cycleId || {};
  const kpis = review.kpis || [];
  const goals = review.goals || [];
  const submitted = Boolean(review.selfReview?.submitted);
  const finalized = review.status === 'Finalized';
  const cycleActive = cycle.status === 'Active';
  const pastDeadline = cycle.selfReviewDeadline && Date.now() > new Date(cycle.selfReviewDeadline).getTime();
  const canEdit = !submitted && !finalized && isAwaitingSelf(review.status) && cycleActive && !pastDeadline;

  // Ratings start empty unless the server already holds one: no pre-filled default
  const [kpiState, setKpiState] = useState(() => Object.fromEntries(kpis.map((k) => [k._id, { rating: k.selfRating ?? null, comments: k.selfComments || '' }])));
  const [goalState, setGoalState] = useState(() => Object.fromEntries(goals.map((g) => [g._id, { rating: g.selfRating ?? null, comments: g.selfComments || '' }])));
  const [summary, setSummary] = useState(review.selfReview?.overallSummary || '');
  const [confirm, setConfirm] = useState(false);
  const [submitSelf, { isLoading: submitting }] = useSubmitSelfReviewMutation();

  // Goals saved through GoalsEditor arrive with new ids; give them an empty rating slot
  useEffect(() => {
    setGoalState((prev) => Object.fromEntries(goals.map((g) => [g._id, prev[g._id] || { rating: g.selfRating ?? null, comments: g.selfComments || '' }])));
    // review.goals, not `goals`: the `|| []` fallback is a new array every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review.goals]);

  const ratedCount = kpis.filter((k) => kpiState[k._id]?.rating != null).length;
  const liveScore = weightedScore(kpis, (k) => kpiState[k._id]?.rating ?? null);
  const ready = kpis.length > 0 && ratedCount === kpis.length;

  const setKpi = (id, patch) => setKpiState((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const setGoal = (id, patch) => setGoalState((s) => ({ ...s, [id]: { ...s[id], ...patch } }));

  const handleSubmit = async () => {
    if (!ready) return;
    try {
      await submitSelf({
        id: review._id,
        kpiRatings: kpis.map((k) => ({ kpiId: k._id, rating: kpiState[k._id].rating, comments: kpiState[k._id].comments || '' })),
        goalRatings: goals.filter((g) => goalState[g._id]?.rating != null).map((g) => ({ goalId: g._id, rating: goalState[g._id].rating, comments: goalState[g._id].comments || '' })),
        overallSummary: summary
      }).unwrap();
      toast.success(`Self-review submitted. Your self score is ${fmtScore(liveScore)} / 5.`);
      setConfirm(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not submit your self-review');
    }
  };

  const blockedReason = submitted || finalized
    ? null
    : !cycleActive
      ? `This cycle is ${cycle.status ? cycle.status.toLowerCase() : 'not open'}, so self-reviews cannot be submitted. Contact HR if you think this is wrong.`
      : pastDeadline
        ? `The self-review deadline passed on ${fmtDate(cycle.selfReviewDeadline)}. Ask your manager or HR if you still need to submit.`
        : null;

  return (
    <div className="space-y-6">
      {/* Cycle header */}
      <section className={cn(cardCls, 'flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between')}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">{cycle.title || 'Review cycle'}</h2>
            <StatusPill status={cycleActive ? 'good' : 'neutral'}>Cycle {cycle.status ? cycle.status.toLowerCase() : 'unknown'}</StatusPill>
          </div>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {periodLabel(cycle)} · {fmtDate(cycle.startDate)} to {fmtDate(cycle.endDate)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {[review.designationId?.title, review.departmentId?.name, review.managerId?.name ? `Manager: ${review.managerId.name}` : 'No manager assigned'].filter(Boolean).join(' · ')}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:min-w-[22rem]">
          <Deadline label="Self-review due" date={cycle.selfReviewDeadline} done={submitted} />
          <Deadline label="Manager review due" date={cycle.managerReviewDeadline} done={review.managerReview?.submitted} />
        </dl>
      </section>

      <StageStepper review={review} />

      {finalized && (
        <>
          <ResultCard review={review}>
            {(review.managerReview?.strengths || review.managerReview?.improvements) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Note title="Strengths your manager noted" text={review.managerReview?.strengths} />
                <Note title="Areas to improve" text={review.managerReview?.improvements} />
              </div>
            )}
          </ResultCard>
          <SelfVsManagerChart kpis={kpis} />
        </>
      )}

      {/* Goals: editable by the owner until the self-review is submitted */}
      <GoalsEditor reviewId={review._id} initialGoals={review.goals || NO_GOALS}isLocked={!canEdit} />

      {/* Self-review */}
      <Section
        title={submitted ? 'My self-review' : 'Rate yourself'}
        subtitle={submitted ? `Submitted ${fmtDate(review.selfReview?.submittedAt)}. It can no longer be changed.` : 'Rate every KPI from 1 to 5. Comments and goal ratings are optional but help your manager.'}
        actions={
          !submitted && kpis.length > 0 && (
            <div className="w-56 space-y-1 text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400"><span className="font-semibold text-slate-900 dark:text-white">{ratedCount} of {kpis.length}</span> KPIs rated</p>
              <Progress value={(ratedCount / kpis.length) * 100} label="KPIs rated" />
            </div>
          )
        }
      >
        {blockedReason && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{blockedReason}
          </p>
        )}
        {submitted && !finalized && (
          <p role="status" className="rounded-lg bg-sky-50 px-3 py-2.5 text-sm text-sky-800 dark:bg-sky-500/10 dark:text-sky-200">
            Your self score was <strong className="tabular-nums">{fmtScore(review.selfReview?.calculatedScore)}</strong> ({ratingLabel(review.selfReview?.calculatedScore)}).
            {review.status === 'Manager_Review' ? ' Your manager is reviewing it now.' : ' Your manager has finished; HR will finalize it next.'}
          </p>
        )}

        {kpis.length === 0 ? (
          <EmptyCard icon={FileText} title="No KPIs on this review">
            No KPI template exists for your designation yet — contact HR.
          </EmptyCard>
        ) : (
          <ol className="space-y-3">
            {kpis.map((k, i) => (
              <KpiCard
                key={k._id}
                index={i}
                kpi={k}
                state={kpiState[k._id] || {}}
                editable={canEdit}
                showManager={finalized}
                onRating={(rating) => setKpi(k._id, { rating })}
                onComment={(comments) => setKpi(k._id, { comments })}
              />
            ))}
          </ol>
        )}

        {goals.length > 0 && (
          <div className={cn(cardCls, 'space-y-3 p-5')}>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Rate your goals <span className="font-normal text-slate-400">(optional)</span></h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Goal ratings help the conversation with your manager; they do not change your score. Click a selected number again to clear it.</p>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {goals.map((g) => {
                const st = goalState[g._id] || {};
                return (
                  <li key={g._id} className="grid gap-3 py-3 lg:grid-cols-[1fr_22rem]">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{g.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Target: {g.targetValue || '—'}{g.weightage ? ` · ${g.weightage}% weight` : ''}</p>
                      {canEdit ? (
                        <input
                          className={cn(inputCls, 'mt-2 h-9')}
                          aria-label={`Comment on goal ${g.title}`}
                          maxLength={1000}
                          placeholder="Comment (optional)"
                          value={st.comments || ''}
                          onChange={(e) => setGoal(g._id, { comments: e.target.value })}
                        />
                      ) : (
                        g.selfComments && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{g.selfComments}</p>
                      )}
                    </div>
                    {canEdit ? (
                      <RatingInput optional value={st.rating ?? null} onChange={(rating) => setGoal(g._id, { rating })} label={`Rating for goal ${g.title}`} />
                    ) : (
                      <RatingReadout label="My rating" value={g.selfRating} />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className={cn(cardCls, 'space-y-2 p-5')}>
          <label htmlFor="self-summary" className="block text-sm font-semibold text-slate-900 dark:text-white">Overall summary <span className="font-normal text-slate-400">(optional)</span></label>
          {canEdit ? (
            <>
              <textarea
                id="self-summary"
                rows={4}
                maxLength={2000}
                className={textareaCls}
                placeholder="Your main achievements this period, what got in the way, and what you want to work on next."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
              <p className="text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{summary.length} / 2000</p>
            </>
          ) : (
            <p id="self-summary" className="whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{review.selfReview?.overallSummary || 'No summary written.'}</p>
          )}
        </div>

        {canEdit && kpis.length > 0 && (
          <div className={cn(cardCls, 'sticky bottom-4 z-10 flex flex-col gap-3 p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between')}>
            <div className="text-sm text-slate-600 dark:text-slate-300">
              Live self score:{' '}
              <strong className="tabular-nums text-slate-900 dark:text-white">{liveScore == null ? '—' : `${fmtScore(liveScore)} / 5`}</strong>
              {liveScore != null && <span className="ml-2"><StatusPill status={ratingState(liveScore)}>{ratingLabel(liveScore)}</StatusPill></span>}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {ready ? 'All KPIs rated. You can submit.' : `Rate ${kpis.length - ratedCount} more KPI${kpis.length - ratedCount === 1 ? '' : 's'} to submit. ${countdownText(cycle.selfReviewDeadline)}.`}
              </p>
            </div>
            <button type="button" className={btn.primary} disabled={!ready} onClick={() => setConfirm(true)}>
              <Send className="h-4 w-4" aria-hidden="true" />Submit self-review
            </button>
          </div>
        )}
      </Section>

      {(submitted || finalized) && <PeerFeedbackReceived feedbacks={review.peerFeedbacks} />}

      <ConfirmDialog
        isOpen={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={handleSubmit}
        title="Submit your self-review?"
        message={`Your self score will be ${fmtScore(liveScore)} / 5. After you submit, you cannot change your ratings, comments, summary or goals; the review moves to your manager.`}
        confirmText="Submit self-review"
        confirmVariant="warning"
        icon={Send}
        isLoading={submitting}
      />
    </div>
  );
}

function Deadline({ label, date, done }) {
  const passed = date && Date.now() > new Date(date).getTime();
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#0A110D]">
      <dt className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><CalendarClock className="h-3 w-3" aria-hidden="true" />{label}</dt>
      <dd className="text-sm font-semibold text-slate-900 dark:text-white">{fmtDate(date)}</dd>
      <dd className="mt-0.5">
        {done ? <StatusPill status="good">Done</StatusPill> : <StatusPill status={passed ? 'critical' : 'neutral'}>{countdownText(date)}</StatusPill>}
      </dd>
    </div>
  );
}

function Note({ title, text }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      <p className="mt-1 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{text || 'Nothing noted.'}</p>
    </div>
  );
}

function RatingReadout({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#0A110D]">
      <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{value ?? '—'}</span>
        <StatusPill status={ratingState(value)}>{ratingLabel(value)}</StatusPill>
      </span>
    </div>
  );
}

function KpiCard({ kpi, index, state, editable, showManager, onRating, onComment }) {
  const commentId = `kpi-comment-${kpi._id}`;
  const missing = editable && state.rating == null;
  return (
    <li className={cn(cardCls, 'space-y-3 p-5 transition-shadow hover:shadow-md', missing ? '' : editable && 'border-emerald-200 dark:border-[#00C471]/30')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-xs font-bold tabular-nums text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{index + 1}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{kpi.title}</h3>
            {kpi.description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{kpi.description}</p>}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:bg-[#0A110D] dark:text-slate-200">{kpi.weightage}% of score</span>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
        <span className="font-semibold text-slate-700 dark:text-slate-200">Target: </span>{kpi.targetCriteria || '—'}
      </p>

      {editable ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            My rating <span className="font-normal text-slate-400">(required)</span>
            {state.rating != null && <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">{state.rating} · {ratingLabel(state.rating)}</span>}
          </p>
          <RatingInput value={state.rating ?? null} onChange={onRating} label={`My rating for ${kpi.title}`} />
          <label htmlFor={commentId} className="sr-only">Comment on {kpi.title}</label>
          <textarea
            id={commentId}
            rows={2}
            maxLength={1000}
            className={textareaCls}
            placeholder="Comment or evidence (optional)"
            value={state.comments || ''}
            onChange={(e) => onComment(e.target.value)}
          />
        </div>
      ) : (
        <div className={cn('grid gap-2', showManager && 'sm:grid-cols-2')}>
          <div className="space-y-1">
            <RatingReadout label="My rating" value={kpi.selfRating} />
            {kpi.selfComments && <p className="px-1 text-sm text-slate-600 dark:text-slate-300">{kpi.selfComments}</p>}
          </div>
          {showManager && (
            <div className="space-y-1">
              <RatingReadout label="Manager's rating" value={kpi.managerRating} />
              {kpi.managerComments && <p className="px-1 text-sm text-slate-600 dark:text-slate-300">{kpi.managerComments}</p>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
