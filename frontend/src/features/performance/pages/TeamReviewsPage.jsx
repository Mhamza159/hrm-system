/**
 * @file TeamReviewsPage.jsx
 * @description Team reviews for Department Managers and HR: who is at which stage of the appraisal,
 * what needs the viewer's action, and the review, finalize and peer-feedback actions.
 * Every number comes from useGetReviewsQuery (scoped by the backend) for the chosen cycle.
 */

import React, { useState, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Users, Search, Star, Award, MessageSquare, Eye, Hourglass, ClipboardCheck, CheckCircle2, Gauge, BarChart3, Table2, UserCheck } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useGetReviewsQuery, useGetReviewCyclesQuery } from '../performanceApi.js';
import { ManagerReviewModal } from '../components/ManagerReviewModal.jsx';
import { FinalizeReviewModal } from '../components/FinalizeReviewModal.jsx';
import { PeerFeedbackModal } from '../components/PeerFeedbackModal.jsx';
import { ReviewDetailModal } from '../components/ReviewDetailModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { selectCurrentUser } from '../../auth/authSlice.js';
import { Avatar, inputCls, cardCls } from '../../../components/common/kit.jsx';
import { KpiTile, KpiGrid, ChartCard, Explainer, Donut, ChartEmpty, StatusPill, foldOther, useChartTheme, fmtPct } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { ChartTooltip, ChartLegend, ViewToggle } from '../../projects/components/timesheetParts.jsx';
import { STAGES, STAGE, stageOf, StagePill, StageStepper, ScoreBadge, RatingStars, deadlineInfo, reviewDeadline, fmtScore } from '../components/reviewKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const ALL = 'all';
const TABS = [
  ['mine', 'Needs my review'],
  ['self', 'Awaiting self-review'],
  ['ready', 'Ready to finalize'],
  ['done', 'Finalized'],
  ['all', 'All']
];
const deptName = (r) => r.departmentId?.name || 'No department';

export const TeamReviewsPage = () => {
  const user = useSelector(selectCurrentUser);
  const myEmpId = String(user?.employeeId?._id || user?.employeeId || '');
  const isOwn = (r) => !!myEmpId && String(r.employeeId?._id || '') === myEmpId;

  const [cyclePick, setCyclePick] = useState(null); // null = default (latest active cycle)
  const [dept, setDept] = useState(ALL);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('mine');
  const [deptTable, setDeptTable] = useState(false);
  const [modal, setModal] = useState(null); // 'detail' | 'manager' | 'finalize' | 'peer'
  const [targetId, setTargetId] = useState(null);

  const { data: cyclesData, isLoading: cyclesLoading, isFetching: fetchingCycles, refetch: refetchCycles } = useGetReviewCyclesQuery();
  const cycles = useMemo(() => cyclesData?.data || [], [cyclesData]);
  const defaultCycle = useMemo(
    () => [...cycles].filter((c) => c.status === 'Active').sort((a, b) => new Date(b.launchedAt || b.startDate) - new Date(a.launchedAt || a.startDate))[0]?._id || ALL,
    [cycles]
  );
  const cycleId = cyclePick ?? defaultCycle;

  const { data: reviewsData, isLoading, isError, isFetching: fetchingReviews, refetch: refetchReviews } = useGetReviewsQuery(
    { cycleId: cycleId === ALL ? undefined : cycleId },
    { skip: cyclesLoading }
  );
  const reviews = useMemo(() => reviewsData?.data || [], [reviewsData]);
  const target = reviews.find((r) => r._id === targetId) || null;
  const open = (kind, r) => {
    setTargetId(r._id);
    setModal(kind);
  };

  const departments = useMemo(() => [...new Set(reviews.map(deptName))].sort(), [reviews]);
  const scoped = useMemo(() => (dept === ALL ? reviews : reviews.filter((r) => deptName(r) === dept)), [reviews, dept]);
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((r) => `${r.employeeId?.name || ''} ${r.employeeId?.employeeCode || ''}`.toLowerCase().includes(q));
  }, [scoped, search]);

  const inTab = {
    mine: (r) => stageOf(r.status) === 'Manager_Review' && !isOwn(r),
    self: (r) => stageOf(r.status) === 'Active',
    ready: (r) => stageOf(r.status) === 'Ready_For_Finalization',
    done: (r) => stageOf(r.status) === 'Finalized',
    all: () => true
  };
  const rows = searched.filter(inTab[tab]);

  const count = (s) => scoped.filter((r) => stageOf(r.status) === s).length;
  const mgrScores = scoped.map((r) => r.managerReview?.calculatedScore).filter((v) => v != null && Number.isFinite(Number(v)));
  const stats = {
    total: scoped.length,
    self: count('Active'),
    mine: scoped.filter(inTab.mine).length,
    ready: count('Ready_For_Finalization'),
    done: count('Finalized'),
    avgMgr: mgrScores.length ? mgrScores.reduce((s, v) => s + Number(v), 0) / mgrScores.length : null,
    mgrCount: mgrScores.length
  };

  const t = useChartTheme();
  const stageColor = (s) => t.series[STAGES.indexOf(s)];
  const donutData = STAGES.map((s) => ({ name: STAGE[s].label, value: scoped.filter((r) => stageOf(r.status) === s).length, color: stageColor(s) }));
  const deptRows = useMemo(() => {
    const m = new Map();
    for (const r of reviews) {
      const k = deptName(r);
      const row = m.get(k) || { name: k, total: 0, Active: 0, Manager_Review: 0, Ready_For_Finalization: 0, Finalized: 0 };
      row.total += 1;
      row[stageOf(r.status)] = (row[stageOf(r.status)] || 0) + 1;
      m.set(k, row);
    }
    return foldOther([...m.values()], 'total', 8, 'Other departments', ['total', ...STAGES]).map((r) => ({ ...r, fullLabel: r.name, short: r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name }));
  }, [reviews]);

  if (cyclesLoading || (isLoading && !reviewsData)) {
    return (
      <div className="mx-auto max-w-7xl p-4 sm:p-6">
        <ScreenSkeleton variant="table" />
      </div>
    );
  }

  const tabCount = (k) => searched.filter(inTab[k]).length;
  const selectedCycle = cycles.find((c) => c._id === cycleId);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Users className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Team reviews
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Score your team's self-reviews, ask colleagues for feedback and sign off final ratings.</p>
        </div>
        <RefreshButton onRefresh={() => { refetchCycles(); refetchReviews(); }} isFetching={fetchingCycles || fetchingReviews} />
      </header>

      {/* Filters */}
      <div className={`${cardCls} grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1.4fr]`}>
        <div>
          <label htmlFor="tr-cycle" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Review cycle</label>
          <Select id="tr-cycle" value={cycleId} onChange={(e) => setCyclePick(e.target.value)} className={inputCls}>
            <option value={ALL}>All cycles</option>
            {cycles.map((c) => <option key={c._id} value={c._id}>{c.title} ({c.status})</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor="tr-dept" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Department</label>
          <Select id="tr-dept" value={dept} onChange={(e) => setDept(e.target.value)} className={inputCls}>
            <option value={ALL}>All departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="tr-search" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">Search</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="tr-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or employee code" className={`${inputCls} pl-9`} />
          </div>
        </div>
      </div>

      {isError ? (
        <div className={`${cardCls} p-8 text-center text-sm text-slate-600 dark:text-slate-300`}>Reviews could not be loaded. Use Refresh to try again.</div>
      ) : (
        <>
          <KpiGrid cols="grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiTile icon={Users} label="In scope" value={stats.total} hint={selectedCycle ? `Reviews in ${selectedCycle.title}` : 'Reviews across all cycles you can see'} />
            <KpiTile icon={Hourglass} tone="blue" label="Awaiting self-review" value={stats.self} hint="Employee has not submitted yet" />
            <KpiTile icon={Star} tone="amber" label="Awaiting my review" value={stats.mine} hint="Self-review done, manager score needed" />
            <KpiTile icon={ClipboardCheck} tone="violet" label="Ready to finalize" value={stats.ready} hint="Manager done, waiting for HR sign-off" />
            <KpiTile icon={CheckCircle2} label="Finalized" value={stats.done} hint={stats.total ? `${fmtPct((stats.done / stats.total) * 100)} of reviews signed off` : 'Signed off by HR'} />
            <KpiTile icon={Gauge} tone="slate" label="Average manager score" value={stats.avgMgr == null ? '—' : `${fmtScore(stats.avgMgr)} / 5`} hint={`From ${stats.mgrCount} submitted manager review${stats.mgrCount === 1 ? '' : 's'}`} />
          </KpiGrid>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <ChartCard title="Where reviews are" subtitle="Share of reviews at each stage">
              {stats.total ? <Donut data={donutData} centerLabel="reviews" /> : <ChartEmpty>No reviews in this cycle and department yet.</ChartEmpty>}
            </ChartCard>
            <ChartCard
              title="Progress by department"
              subtitle="Number of reviews at each stage, per department"
              actions={<ViewToggle asTable={deptTable} onChange={setDeptTable} icons={[BarChart3, Table2]} />}
              footer={!deptTable && deptRows.length > 0 && <ChartLegend items={STAGES.map((s) => ({ label: STAGE[s].label, color: stageColor(s) }))} />}
            >
              {deptRows.length === 0 ? (
                <ChartEmpty>Departments appear once the cycle has reviews.</ChartEmpty>
              ) : deptTable ? (
                <div className="overflow-x-auto px-2">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs text-slate-600 dark:border-[#1A3125] dark:text-slate-300">
                        <th className="px-2 py-2 font-semibold">Department</th>
                        <th className="px-2 py-2 font-semibold">Total</th>
                        {STAGES.map((s) => <th key={s} className="px-2 py-2 font-semibold">{STAGE[s].short}</th>)}
                        <th className="px-2 py-2 font-semibold">Finalized %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deptRows.map((r) => (
                        <tr key={r.name} className="border-b border-slate-50 text-slate-700 dark:border-[#13221B] dark:text-slate-200">
                          <td className="px-2 py-2">{r.name}</td>
                          <td className="px-2 py-2 tabular-nums">{r.total}</td>
                          {STAGES.map((s) => <td key={s} className="px-2 py-2 tabular-nums">{r[s] || 0}</td>)}
                          <td className="px-2 py-2 tabular-nums">{fmtPct(r.total ? (r.Finalized / r.total) * 100 : null)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer>
                    <BarChart data={deptRows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                      <XAxis dataKey="short" tick={t.tick} axisLine={false} tickLine={false} interval={0} />
                      <YAxis allowDecimals={false} tick={t.tick} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                      {STAGES.map((s, i) => (
                        <Bar key={s} dataKey={s} name={STAGE[s].label} stackId="stage" fill={stageColor(s)} maxBarSize={28} radius={i === STAGES.length - 1 ? [4, 4, 0, 0] : 0} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>
          </div>

          <Explainer title="How team reviews work">
            <p>Each review moves through four steps. First the employee rates themselves on every KPI and writes a summary before the self-review deadline.</p>
            <p>Then the manager (the direct manager, the department head or HR) rates every KPI, can rate personal goals, writes strengths and areas to improve, and recommends a raise. Nobody can review their own appraisal.</p>
            <p>Next HR finalizes: it sets the final 1–5 rating and approves a raise. That only records the decision. HR applies the raise in the payroll module, so salary does not change here.</p>
            <p>Scores are weighted averages of the 1–5 KPI ratings using each KPI's weight. Peer feedback is optional: up to 5 colleagues can be asked, and the employee never sees who answered.</p>
          </Explainer>

          {/* Queue */}
          <section className="space-y-3">
            <div className={tabBarCls} role="tablist" aria-label="Review stage">
              {TABS.map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tabCls(tab === k)}>
                  {l} <span className="tabular-nums opacity-80">({tabCount(k)})</span>
                </button>
              ))}
            </div>

            {rows.length === 0 ? (
              <div className={`${cardCls} p-10 text-center`}>
                <UserCheck className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">Nothing here</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  {reviews.length === 0 ? 'No reviews in this cycle yet. Reviews appear when HR launches a cycle.' : 'No reviews match this tab and filters. Try another tab or clear the search.'}
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {rows.map((r) => {
                  const stage = stageOf(r.status);
                  const own = isOwn(r);
                  const dl = deadlineInfo(reviewDeadline(r));
                  const peers = r.peerFeedbacks || [];
                  const answered = peers.filter((p) => p.submitted).length;
                  return (
                    <li key={r._id} className={`${cardCls} grid gap-3 p-4 transition-colors hover:border-emerald-300 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_auto] lg:items-center dark:hover:border-[#00C471]/40`}>
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={r.employeeId?.name} src={r.employeeId?.avatar} />
                        <div className="min-w-0">
                          <button type="button" onClick={() => open('detail', r)} className="truncate text-left text-sm font-semibold text-slate-900 hover:text-[#049856] cursor-pointer dark:text-white dark:hover:text-emerald-300">
                            {r.employeeId?.name || 'Unknown employee'}{own && <span className="ms-1 text-xs font-normal text-slate-500">(you)</span>}
                          </button>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{r.employeeId?.employeeCode} · {r.designationId?.title || 'No designation'} · {deptName(r)}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">Manager: {r.managerId?.name || 'not set'}</p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <StagePill status={r.status} />
                        <StageStepper status={r.status} compact />
                        {dl ? <StatusPill status={dl.status}>{dl.text}</StatusPill> : <span className="block text-xs text-slate-500 dark:text-slate-400">No deadline at this step</span>}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          <ScoreBadge label="Self" value={r.selfReview?.calculatedScore} tone="blue" />
                          <ScoreBadge label="Manager" value={r.managerReview?.calculatedScore} tone="amber" />
                        </div>
                        {stage === 'Finalized' ? <RatingStars value={r.finalAppraisal?.finalRating ?? null} /> : <span className="block text-xs text-slate-500 dark:text-slate-400">Final rating pending</span>}
                        <span className="block text-xs text-slate-500 dark:text-slate-400">Peer feedback {answered}/{peers.length}</span>
                      </div>

                      <div className="flex flex-wrap gap-2 lg:justify-end">
                        <button type="button" onClick={() => open('detail', r)} className={tintBtn.slate} aria-label={`View review of ${r.employeeId?.name}`}>
                          <Eye className="h-4 w-4" aria-hidden="true" /> View
                        </button>
                        {stage === 'Manager_Review' && (
                          <Can perform="performance.review.submit">
                            <button type="button" onClick={() => open('manager', r)} disabled={own} title={own ? 'You cannot review your own appraisal' : 'Score this review'} className={tintBtn.amber}>
                              <Star className="h-4 w-4" aria-hidden="true" /> Review
                            </button>
                          </Can>
                        )}
                        {stage === 'Ready_For_Finalization' && (
                          <Can perform="performance.review.finalize">
                            <button type="button" onClick={() => open('finalize', r)} disabled={own} title={own ? 'You cannot finalize your own appraisal' : 'Set the final rating and raise'} className={tintBtn.emerald}>
                              <Award className="h-4 w-4" aria-hidden="true" /> Finalize
                            </button>
                          </Can>
                        )}
                        {stage !== 'Finalized' && (
                          <Can perform="performance.peer.manage">
                            <button type="button" onClick={() => open('peer', r)} className={tintBtn.sky} title="Ask colleagues for feedback" aria-label={`Request peer feedback for ${r.employeeId?.name}`}>
                              <MessageSquare className="h-4 w-4" aria-hidden="true" /> Peers
                            </button>
                          </Can>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <ReviewDetailModal
        isOpen={modal === 'detail'}
        onClose={() => setModal(null)}
        review={target}
        onOpenManagerReview={(r) => open('manager', r)}
        onOpenFinalize={(r) => open('finalize', r)}
        onOpenPeerFeedback={(r) => open('peer', r)}
      />
      <ManagerReviewModal isOpen={modal === 'manager'} onClose={() => setModal(null)} review={target} />
      <FinalizeReviewModal isOpen={modal === 'finalize'} onClose={() => setModal(null)} review={target} />
      <PeerFeedbackModal isOpen={modal === 'peer'} onClose={() => setModal(null)} reviewId={target?._id} review={target} />
    </div>
  );
};
