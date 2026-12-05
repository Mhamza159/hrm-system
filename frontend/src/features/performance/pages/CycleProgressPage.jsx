/**
 * @file CycleProgressPage.jsx
 * @description Progress and results of one appraisal cycle: completion gauge, stage counts,
 * department completion, rating distribution, department averages, self vs manager gaps,
 * increments, top and bottom performers and the overdue lists.
 *
 * SPECIFICATION:
 * - Module: M19 Performance & Appraisal (BUILD-GUIDE Section 22 · Row 19.9)
 */

import React, { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle, BarChart3, Bell, CheckCircle2, ClipboardList, FileWarning, Hourglass, Percent, Table2, TrendingDown, TrendingUp, UserCheck, Users
} from 'lucide-react';
import { useGetCycleProgressQuery, useGetCycleAnalyticsQuery, useRemindCycleMutation } from '../performanceApi.js';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { Avatar, cardCls } from '../../../components/common/kit.jsx';
import { ChartCard, ChartEmpty, Explainer, KpiGrid, KpiTile, RadialGauge, Section, useChartTheme } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { ChartLegend, ChartTooltip, ViewToggle } from '../../projects/components/timesheetParts.jsx';
import { CycleStatusChip, CycleTimeline, RATING_LABELS, STAGES, fmtRating, periodLabel, stagesFromStatusCounts, useStageColors } from '../components/cycleKit.jsx';

const axisProps = (t) => ({ tick: t.tick, axisLine: false, tickLine: false });
const r1 = (v) => (v == null ? '—' : Number(v).toFixed(1));
const signed = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${Number(v).toFixed(1)}`);
const short = (s, n = 14) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

const thCls = 'px-3 py-2 text-left text-xs font-semibold text-slate-500 dark:text-slate-400';
const tdCls = 'px-3 py-2 text-sm text-slate-700 dark:text-slate-200';

function Table({ head, rows, empty }) {
  if (!rows.length) return <ChartEmpty>{empty}</ChartEmpty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px]">
        <thead className="border-b border-slate-100 dark:border-[#1A3125]">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`${thCls} ${i ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((cells, ri) => (
            <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
              {cells.map((v, i) => (
                <td key={i} className={`${tdCls} ${i ? 'text-right tabular-nums' : ''}`}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Person = ({ p, sub }) => (
  <span className="flex min-w-0 items-center gap-2.5">
    <Avatar name={p?.name} src={p?.avatar} size="sm" />
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{p?.name || 'Unknown'}</span>
      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[p?.employeeCode, sub].filter(Boolean).join(' · ')}</span>
    </span>
  </span>
);

const Skeleton = ({ h = 'h-64' }) => <div className={`${h} animate-pulse rounded-lg bg-slate-100 dark:bg-[#13221B]`} />;

export const CycleProgressPage = () => {
  const { id } = useParams();
  const t = useChartTheme();
  const stageColors = useStageColors();
  const [deptTable, setDeptTable] = useState(false);
  const [avgTable, setAvgTable] = useState(false);
  const [overdueTab, setOverdueTab] = useState('self');

  const { data: pRes, isLoading, isFetching, refetch, error } = useGetCycleProgressQuery(id);
  const { data: aRes, isLoading: aLoading, isFetching: aFetching, refetch: aRefetch, error: aError } = useGetCycleAnalyticsQuery(id);
  const [remindCycle, { isLoading: reminding }] = useRemindCycleMutation();
  const p = pRes?.data;
  const a = aRes?.data;

  const stageRows = useMemo(() => {
    const s = stagesFromStatusCounts(p?.statusCounts);
    return STAGES.map((st, i) => ({ name: st.label, value: s[st.key], fill: stageColors[i] }));
  }, [p, stageColors]);

  const deptRows = useMemo(
    () =>
      (p?.departmentBreakdown || [])
        .map((d) => ({
          name: short(d.department),
          fullLabel: d.department,
          // The counts are cumulative (finalized ⊂ manager done ⊂ self done); split them so the stack adds up to the total
          finalized: d.completed,
          managerDone: Math.max(0, d.managerDone - d.completed),
          selfDone: Math.max(0, d.selfDone - d.managerDone),
          notStarted: Math.max(0, d.total - d.selfDone),
          raw: d
        }))
        .sort((x, y) => y.raw.total - x.raw.total),
    [p]
  );

  const avgRows = useMemo(
    () => (a?.departmentAverages || []).map((d) => ({ name: short(d.department), fullLabel: d.department, self: d.selfAvg, manager: d.managerAvg, final: d.finalAvg, raw: d })),
    [a]
  );
  const gapRows = useMemo(
    () => (a?.selfVsManager?.rows || []).slice(0, 12).map((r) => ({ name: short(r.name, 16), fullLabel: `${r.name}${r.department ? ` · ${r.department}` : ''}`, gap: r.gap, raw: r })),
    [a]
  );

  const refresh = () => {
    refetch();
    aRefetch();
  };

  const remind = async () => {
    try {
      const r = await remindCycle(id).unwrap();
      const d = r?.data || {};
      const parts = [`${d.selfReminded ?? 0} employees reminded to finish their self-review`, `${d.managersReminded ?? 0} managers reminded`];
      if (d.withoutManager) parts.push(`${d.withoutManager} reviews have no manager assigned`);
      toast.success('Reminders sent', { description: parts.join(' · ') });
    } catch (e) {
      toast.error(e?.data?.message || 'Could not send reminders');
    }
  };

  if (isLoading && !p) return <ScreenSkeleton variant="cards" />;
  if (!p) {
    return (
      <div className="space-y-4">
        <BackButton fallback="/performance/cycles" />
        <div className={`${cardCls} mx-auto max-w-md p-8 text-center`}>
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" aria-hidden="true" />
          <h1 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">Could not load this cycle</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{error?.data?.message || 'It may have been deleted, or you may not have access.'}</p>
        </div>
      </div>
    );
  }

  const ratingTotal = (a?.ratingDistribution || []).reduce((s, r) => s + r.count, 0);
  const inc = a?.increments || {};
  const svm = a?.selfVsManager || {};
  const overdueSelf = p.overdueSelfReviewers || [];
  const overdueMgr = p.overdueManagerReviewers || [];
  const overdueList = overdueTab === 'self' ? overdueSelf : overdueMgr;
  const analyticsBlocked = aError && !a;

  return (
    <div className="space-y-6">
      <BackButton fallback="/performance/cycles" label="Back to cycles" />

      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {p.title} <CycleStatusChip status={p.status} />
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{periodLabel(p)} · progress and results, updated live from every review in the cycle.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refresh} isFetching={isFetching || aFetching} />
          {p.status === 'Active' && (
            <Can perform="performance.cycle.manage">
              <button type="button" className={tintBtn.amber} onClick={remind} disabled={reminding}>
                <Bell className={`h-3.5 w-3.5 ${reminding ? 'animate-pulse' : ''}`} /> {reminding ? 'Sending' : 'Send reminders'}
              </button>
            </Can>
          )}
        </div>
      </header>

      <div className={`${cardCls} p-4`}>
        <CycleTimeline {...p} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <ChartCard title="Completion" subtitle="Share of reviews that are finalized.">
          <RadialGauge
            value={p.completionRatePercent}
            label="Completion"
            caption={`${p.finalizedCount} of ${p.totalReviews} finalized`}
            bands={{ good: 90, warning: 50 }}
          />
        </ChartCard>
        <KpiGrid cols="grid-cols-2 xl:grid-cols-3">
          <KpiTile icon={Users} label="Total reviews" value={p.totalReviews} hint="One per employee included at launch." />
          <KpiTile icon={Hourglass} tone="amber" label="Awaiting self-review" value={p.statusCounts?.Active || 0} hint="The employee has not submitted their self-review." />
          <KpiTile icon={ClipboardList} tone="blue" label="Awaiting manager" value={p.statusCounts?.Manager_Review || 0} hint="Self-review is in; the manager has not rated yet." />
          <KpiTile icon={UserCheck} tone="violet" label="Ready to finalize" value={p.statusCounts?.Ready_For_Finalization || 0} hint="Both reviews are in; HR can finalize." />
          <KpiTile icon={CheckCircle2} label="Finalized" value={p.finalizedCount} hint="Final rating and increment recorded." />
          <KpiTile
            icon={FileWarning}
            tone={p.noTemplateCount ? 'rose' : 'slate'}
            label="Reviews without KPIs"
            value={p.noTemplateCount}
            status={p.noTemplateCount ? 'warning' : 'good'}
            statusText={p.noTemplateCount ? 'No template at launch' : 'All covered'}
            hint="Their designation had no active KPI template when the cycle launched."
          />
        </KpiGrid>
      </div>

      <Section title="Progress" subtitle="Where every review stands and how each department is moving.">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ChartCard title="Review stages" subtitle="Number of reviews at each stage right now.">
            {p.totalReviews ? (
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={stageRows} margin={{ top: 20, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="name" {...axisProps(t)} interval={0} tickFormatter={(v) => short(v, 12)} />
                    <YAxis allowDecimals={false} {...axisProps(t)} />
                    <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                    <Bar dataKey="value" name="Reviews" radius={[4, 4, 0, 0]} maxBarSize={48}>
                      {stageRows.map((r) => (
                        <Cell key={r.name} fill={r.fill} />
                      ))}
                      <LabelList dataKey="value" position="top" fill={t.tick.fill} fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <ChartEmpty>No reviews in this cycle yet.</ChartEmpty>
            )}
          </ChartCard>

          <ChartCard
            title="Department completion"
            subtitle="Each bar is a department's reviews, split by how far they have got."
            actions={<ViewToggle asTable={deptTable} onChange={setDeptTable} icons={[BarChart3, Table2]} />}
            footer={!deptTable && deptRows.length > 0 && (
              <ChartLegend
                items={[
                  { label: 'Finalized', color: stageColors[3] },
                  { label: 'Ready to finalize', color: stageColors[2] },
                  { label: 'Awaiting manager', color: stageColors[1] },
                  { label: 'Awaiting self-review', color: stageColors[0] }
                ]}
              />
            )}
          >
            {!deptRows.length ? (
              <ChartEmpty>No departments to show yet.</ChartEmpty>
            ) : deptTable ? (
              <Table
                head={['Department', 'Reviews', 'Self done', 'Manager done', 'Finalized', 'Complete']}
                rows={deptRows.map(({ raw: d }) => [d.department, d.total, d.selfDone, d.managerDone, d.completed, `${d.percent}%`])}
              />
            ) : (
              <div style={{ height: Math.max(200, deptRows.length * 36 + 40) }}>
                <ResponsiveContainer>
                  <BarChart data={deptRows} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
                    <XAxis type="number" allowDecimals={false} {...axisProps(t)} />
                    <YAxis type="category" dataKey="name" width={110} {...axisProps(t)} />
                    <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                    <Bar dataKey="finalized" name="Finalized" stackId="d" fill={stageColors[3]} maxBarSize={22} />
                    <Bar dataKey="managerDone" name="Ready to finalize" stackId="d" fill={stageColors[2]} maxBarSize={22} />
                    <Bar dataKey="selfDone" name="Awaiting manager" stackId="d" fill={stageColors[1]} maxBarSize={22} />
                    <Bar dataKey="notStarted" name="Awaiting self-review" stackId="d" fill={stageColors[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>
      </Section>

      <Section title="Results" subtitle="Ratings and increments from submitted and finalized reviews.">
        {analyticsBlocked ? (
          <p className={`${cardCls} p-4 text-sm text-slate-600 dark:text-slate-300`}>{aError?.data?.message || 'Results could not be loaded.'}</p>
        ) : aLoading && !a ? (
          <div className="grid gap-4 xl:grid-cols-2">
            <Skeleton />
            <Skeleton />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard
                title="Rating distribution"
                subtitle={a?.averageFinalRating != null ? `Final ratings of ${ratingTotal} finalized reviews · average ${fmtRating(a.averageFinalRating)} / 5` : 'Final ratings of finalized reviews.'}
                footer={
                  ratingTotal > 0 && (
                    <p className="px-5 pb-4 text-xs text-slate-500 dark:text-slate-400">
                      {[1, 2, 3, 4, 5].map((r) => `${r} ${RATING_LABELS[r]}`).join(' · ')}
                    </p>
                  )
                }
              >
                {ratingTotal ? (
                  <div className="h-60">
                    <ResponsiveContainer>
                      <BarChart data={(a.ratingDistribution || []).map((r) => ({ ...r, name: String(r.rating), fullLabel: `${r.rating} · ${RATING_LABELS[r.rating]}` }))} margin={{ top: 20, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                        <XAxis dataKey="name" {...axisProps(t)} />
                        <YAxis allowDecimals={false} {...axisProps(t)} />
                        <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                        <Bar dataKey="count" name="Reviews" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={40}>
                          <LabelList dataKey="count" position="top" fill={t.tick.fill} fontSize={11} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <ChartEmpty>No finalized reviews yet. Ratings appear here as HR finalizes them.</ChartEmpty>
                )}
              </ChartCard>

              <ChartCard
                title="Department averages"
                subtitle="Average self, manager and final rating per department, on the 1 to 5 scale."
                actions={<ViewToggle asTable={avgTable} onChange={setAvgTable} icons={[BarChart3, Table2]} />}
                footer={!avgTable && avgRows.length > 0 && (
                  <ChartLegend
                    items={[
                      { label: 'Self', color: t.series[2] },
                      { label: 'Manager', color: t.series[1] },
                      { label: 'Final', color: t.series[0] }
                    ]}
                  />
                )}
              >
                {!avgRows.length ? (
                  <ChartEmpty>No ratings submitted yet.</ChartEmpty>
                ) : avgTable ? (
                  <Table
                    head={['Department', 'Self', 'Manager', 'Final', 'Finalized']}
                    rows={avgRows.map(({ raw: d }) => [d.department, r1(d.selfAvg), r1(d.managerAvg), r1(d.finalAvg), d.finalizedCount])}
                  />
                ) : (
                  <div className="h-60">
                    <ResponsiveContainer>
                      <BarChart data={avgRows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barGap={2}>
                        <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                        <XAxis dataKey="name" interval={0} {...axisProps(t)} />
                        <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} {...axisProps(t)} />
                        <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => r1(v)} />} />
                        <Bar dataKey="self" name="Self" fill={t.series[2]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="manager" name="Manager" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        <Bar dataKey="final" name="Final" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartCard>
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <ChartCard
                title="Self vs manager"
                subtitle="Positive means the employee rated themselves higher than their manager did. The 12 largest gaps are shown."
                footer={
                  gapRows.length > 0 && (
                    <ChartLegend
                      items={[
                        { label: 'Rated themselves higher', color: t.series[2] },
                        { label: 'Rated themselves lower', color: t.series[1] }
                      ]}
                    />
                  )
                }
              >
                {gapRows.length ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 px-2 text-center">
                      {[
                        ['Average gap', signed(svm.averageGap)],
                        ['Rated higher by 1+', svm.overRaters ?? 0],
                        ['Rated lower by 1+', svm.underRaters ?? 0]
                      ].map(([l, v]) => (
                        <div key={l} className="rounded-lg bg-slate-50 px-2 py-2 dark:bg-[#0A110D]">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{v}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{l}</p>
                        </div>
                      ))}
                    </div>
                    <div style={{ height: gapRows.length * 30 + 40 }}>
                      <ResponsiveContainer>
                        <BarChart data={gapRows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
                          <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
                          <XAxis type="number" domain={[-4, 4]} ticks={[-4, -2, 0, 2, 4]} {...axisProps(t)} />
                          <YAxis type="category" dataKey="name" width={120} {...axisProps(t)} />
                          <ReferenceLine x={0} stroke={t.axis} />
                          <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v, item) => `${signed(v)} (self ${r1(item?.payload?.raw?.selfScore)}, manager ${r1(item?.payload?.raw?.managerScore)})`} />} />
                          <Bar dataKey="gap" name="Gap" maxBarSize={18} radius={4}>
                            {gapRows.map((r) => (
                              <Cell key={r.raw.reviewId} fill={r.gap >= 0 ? t.series[2] : t.series[1]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                ) : (
                  <ChartEmpty>Gaps appear once both the self-review and the manager review are in.</ChartEmpty>
                )}
              </ChartCard>

              <ChartCard title="Increments" subtitle="Average salary increase percentages for this cycle." bodyClass="px-5 pb-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Recommended by managers</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{inc.recommendedAvg == null ? '—' : `${r1(inc.recommendedAvg)}%`}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">from {inc.recommendedCount || 0} manager reviews</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Approved at finalizing</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{inc.approvedAvg == null ? '—' : `${r1(inc.approvedAvg)}%`}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{inc.approvedCount || 0} reviews with a raise</p>
                  </div>
                </div>
                {inc.recommendedAvg != null && inc.approvedAvg != null && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    {inc.approvedAvg >= inc.recommendedAvg ? <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> : <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />}
                    Approved is {r1(Math.abs(inc.approvedAvg - inc.recommendedAvg))} points {inc.approvedAvg >= inc.recommendedAvg ? 'above' : 'below'} what managers recommended.
                  </p>
                )}
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <Percent className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Finalizing does not change anyone's salary. HR applies approved raises in the payroll module.
                </p>
              </ChartCard>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {[
                ['Top performers', 'Highest scores in this cycle (final rating when finalized, otherwise the latest submitted score).', a?.topPerformers || [], 'No scores yet.'],
                ['Needs attention', 'Lowest scores in this cycle. Shown once more than five people have a score.', a?.bottomPerformers || [], 'Not enough scores yet to show a bottom list.']
              ].map(([title, sub, list, empty]) => (
                <ChartCard key={title} title={title} subtitle={sub} bodyClass="px-2 pb-3">
                  {list.length ? (
                    <ol className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                      {list.map((x, i) => (
                        <li key={x.reviewId} className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="w-4 text-xs tabular-nums text-slate-400">{i + 1}</span>
                            <Person p={x} sub={x.department} />
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{fmtRating(x.score)}</span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">{x.finalized ? 'final' : 'not final yet'}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <ChartEmpty>{empty}</ChartEmpty>
                  )}
                </ChartCard>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="Overdue" subtitle="Reviews past their deadline. Send reminders to nudge everyone at once.">
        <div className={cardCls}>
          <div className="p-3">
            <div className={tabBarCls} role="tablist" aria-label="Overdue lists">
              <button type="button" role="tab" aria-selected={overdueTab === 'self'} className={tabCls(overdueTab === 'self')} onClick={() => setOverdueTab('self')}>
                Self-reviews <span className="tabular-nums opacity-80">{overdueSelf.length}</span>
              </button>
              <button type="button" role="tab" aria-selected={overdueTab === 'mgr'} className={tabCls(overdueTab === 'mgr')} onClick={() => setOverdueTab('mgr')}>
                Manager reviews <span className="tabular-nums opacity-80">{overdueMgr.length}</span>
              </button>
            </div>
          </div>
          {overdueList.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead className="border-y border-slate-100 dark:border-[#1A3125]">
                  <tr>
                    {['Employee', 'Department', 'Designation', 'Manager'].map((h) => (
                      <th key={h} scope="col" className={thCls}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {overdueList.map((r) => (
                    <tr key={r.reviewId} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                      <td className={tdCls}>
                        <Person p={r.employee} />
                      </td>
                      <td className={tdCls}>{r.department || '—'}</td>
                      <td className={tdCls}>{r.designation || '—'}</td>
                      <td className={tdCls}>{r.manager ? <Person p={r.manager} /> : <span className="text-amber-700 dark:text-amber-300">No manager assigned</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ChartEmpty>
              {overdueTab === 'self' ? 'Nobody is late with their self-review.' : 'No manager reviews are overdue.'}
            </ChartEmpty>
          )}
        </div>
      </Section>

      <Explainer title="How this page works">
        <p>Every employee included when the cycle launched has one review. It moves from self-review, to manager review, to ready to finalize, to finalized; completion is the share that is finalized.</p>
        <p>Department completion splits each department's reviews by the furthest step they have reached, so the bar always adds up to the department's total.</p>
        <p>Ratings use a 1 to 5 scale: {[1, 2, 3, 4, 5].map((r) => `${r} ${RATING_LABELS[r].toLowerCase()}`).join(', ')}. The self vs manager gap is the self score minus the manager score.</p>
        <p>A self-review is overdue once its deadline has passed without a submission; a manager review is overdue when the self-review is in but the manager deadline has passed.</p>
        <p>Approved increments are recorded when HR finalizes a review. Nothing changes in salaries until HR applies them in payroll.</p>
      </Explainer>
    </div>
  );
};
