/**
 * @file LifecycleDashboardPage.jsx
 * @description Lifecycle overview for HR and managers: joiners and leavers, resignation reasons,
 * pipeline status, onboarding completion by department, upcoming exits, overdue tasks and exit
 * interview sentiment. Every number comes from GET /onboarding/overview (scoped by the backend).
 */

import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle, BarChart3, ClipboardCheck, DoorOpen, FileText, Hourglass, LayoutTemplate, LogOut, Table2, UserPlus, Users
} from 'lucide-react';
import { useGetLifecycleOverviewQuery } from '../onboardingApi.js';
import { Can } from '../../../components/common/Can.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { cardCls } from '../../../components/common/kit.jsx';
import { ChartCard, ChartEmpty, Donut, Explainer, KpiGrid, KpiTile, Meter, RadialGauge, Section, foldOther, useChartTheme } from '../../projects/components/reportKit.jsx';
import { Chip, tintBtn } from '../../projects/components/projectParts.jsx';
import { ChartLegend, ChartTooltip, ViewToggle } from '../../projects/components/timesheetParts.jsx';
import {
  ASSIGNEES, CHECKLIST_STATUS, CategoryChip, EXIT_RATINGS, PersonCell, RESIGNATION_REASONS, RESIGNATION_STATUS, ResignationStatusChip, dueInfo, fmtDate
} from '../components/lifecycleKit.jsx';

const axisProps = (t) => ({ tick: t.tick, axisLine: false, tickLine: false });
const thCls = 'px-3 py-2 text-left text-xs font-semibold text-slate-500 dark:text-slate-400';
const tdCls = 'px-3 py-2 text-sm text-slate-700 dark:text-slate-200';
const rowBtnCls =
  'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:bg-[#13221B]';

/** Fill colour per checklist status tone; the segment is always printed with its label */
const SEGMENT_FILL = { slate: 'bg-slate-400', blue: 'bg-sky-500', emerald: 'bg-[#00C471]', zinc: 'bg-zinc-300 dark:bg-zinc-600' };
const STATUS_KEYS = ['pending', 'in_progress', 'completed', 'cancelled'];

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px]">
        <thead className="border-b border-slate-100 dark:border-[#1A3125]">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`${thCls} ${i ? 'text-right' : ''}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((cells, ri) => (
            <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
              {cells.map((v, i) => (
                <td key={i} className={`${tdCls} ${i ? 'text-right tabular-nums' : ''}`}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One stacked bar of checklist statuses with a labelled count under each segment */
function StatusStack({ title, counts = {} }) {
  const total = STATUS_KEYS.reduce((s, k) => s + (counts[k] || 0), 0);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
        <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{total} total</span>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="img" aria-label={`${title}: ${STATUS_KEYS.map((k) => `${counts[k] || 0} ${CHECKLIST_STATUS[k].label}`).join(', ')}`}>
        {total > 0 &&
          STATUS_KEYS.map((k) =>
            counts[k] ? <div key={k} className={SEGMENT_FILL[CHECKLIST_STATUS[k].tone]} style={{ width: `${(counts[k] / total) * 100}%` }} /> : null
          )}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        {STATUS_KEYS.map((k) => (
          <li key={k} className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className={`h-2 w-2 shrink-0 rounded-sm ${SEGMENT_FILL[CHECKLIST_STATUS[k].tone]}`} aria-hidden="true" />
            {CHECKLIST_STATUS[k].label}
            <span className="ml-auto font-semibold tabular-nums text-slate-900 dark:text-white">{counts[k] || 0}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LifecycleDashboardPage() {
  const navigate = useNavigate();
  const t = useChartTheme();
  const [trendTable, setTrendTable] = useState(false);
  const [reasonTable, setReasonTable] = useState(false);
  const { data: res, isLoading, isFetching, error, refetch } = useGetLifecycleOverviewQuery();
  const d = res?.data;

  const trend = d?.trend || [];
  const trendHasData = trend.some((m) => m.joiners || m.leavers);
  const reasons = useMemo(
    () => foldOther((d?.reasons || []).map((r) => ({ name: RESIGNATION_REASONS[r.reason] || r.reason, value: r.count })), 'value'),
    [d]
  );
  const depts = useMemo(() => [...(d?.onboardingByDepartment || [])].sort((a, b) => b.averageProgress - a.averageProgress), [d]);
  const ratings = useMemo(
    () => (d?.exitInterviews?.averages || []).map((a) => ({ name: EXIT_RATINGS[a.key] || a.key, average: a.average })),
    [d]
  );

  if (isLoading && !d) return <ScreenSkeleton variant="cards" title="Loading lifecycle overview" />;
  if (!d) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;

  const c = d.counts || {};
  const series = [
    { key: 'joiners', label: 'Joiners', color: t.series[0] },
    { key: 'leavers', label: 'Leavers', color: t.series[1] }
  ];
  const upcoming = d.upcomingExits || [];
  const overdue = d.overdueTasks || [];
  const ei = d.exitInterviews;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Lifecycle overview</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Who is joining, who is leaving, and what still needs doing to get them there.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          <Link to="/onboarding" className={tintBtn.emerald}><UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Onboarding</Link>
          <Link to="/resignations" className={tintBtn.amber}><FileText className="h-3.5 w-3.5" aria-hidden="true" /> Resignations</Link>
          <Link to="/offboarding" className={tintBtn.sky}><DoorOpen className="h-3.5 w-3.5" aria-hidden="true" /> Exit clearance</Link>
          <Can perform="onboard.manage">
            <Link to="/onboarding/templates" className={tintBtn.violet}><LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" /> Templates</Link>
          </Can>
        </div>
      </header>

      <KpiGrid cols="grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        <KpiTile icon={UserPlus} label="Active onboardings" value={c.activeOnboardings || 0} hint="Not started or in progress." />
        <KpiTile
          icon={AlertTriangle}
          tone={c.overdueTasks ? 'rose' : 'slate'}
          label="Overdue tasks"
          value={c.overdueTasks || 0}
          status={c.overdueTasks ? 'critical' : 'good'}
          statusText={c.overdueTasks ? 'Needs attention' : 'All on time'}
          hint="Open tasks past their due date, joiners and leavers."
        />
        <KpiTile icon={FileText} tone="amber" label="Pending resignations" value={c.pendingResignations || 0} hint="Submitted and waiting for a decision." />
        <KpiTile icon={Hourglass} tone="violet" label="In notice" value={c.inNotice || 0} hint="Accepted resignations still serving notice." />
        <KpiTile icon={LogOut} tone="rose" label="Exits this month" value={c.exitsThisMonth || 0} hint="Last working day falls in this month." />
        <KpiTile icon={Users} label="Joiners this month" value={c.joinersThisMonth || 0} hint="Joining date falls in this month." />
        <KpiTile icon={ClipboardCheck} tone="blue" label="Active clearances" value={c.activeClearances || 0} hint="Exit clearances not yet completed." />
      </KpiGrid>

      <Section title="Movement" subtitle="Joiners against leavers, and why people resign.">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ChartCard
            title="Joiners and leavers by month"
            subtitle="Last six months."
            actions={<ViewToggle asTable={trendTable} onChange={setTrendTable} icons={[BarChart3, Table2]} />}
            footer={!trendTable && trendHasData && <ChartLegend items={series} />}
          >
            {!trendHasData ? (
              <ChartEmpty>No one joined or left in the last six months.</ChartEmpty>
            ) : trendTable ? (
              <Table head={['Month', 'Joiners', 'Leavers', 'Net']} rows={trend.map((m) => [m.month, m.joiners, m.leavers, m.joiners - m.leavers])} />
            ) : (
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={trend} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="month" {...axisProps(t)} />
                    <YAxis allowDecimals={false} {...axisProps(t)} />
                    <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                    {series.map((s) => (
                      <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          <ChartCard
            title="Resignation reasons"
            subtitle="Reason given on each resignation."
            actions={reasons.length > 0 && <ViewToggle asTable={reasonTable} onChange={setReasonTable} icons={[BarChart3, Table2]} />}
          >
            {!reasons.length ? (
              <ChartEmpty>No resignations yet.</ChartEmpty>
            ) : reasonTable ? (
              <Table head={['Reason', 'Resignations']} rows={reasons.map((r) => [r.name, r.value])} />
            ) : (
              <div className="px-2 py-2">
                <Donut data={reasons} centerLabel="resignations" />
              </div>
            )}
          </ChartCard>
        </div>
      </Section>

      <Section title="Pipeline" subtitle="Where every checklist and resignation stands right now.">
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard title="Checklist status" subtitle="Onboarding checklists and exit clearances." bodyClass="space-y-5 px-5 pb-5 pt-1">
            <StatusStack title="Onboarding" counts={d.onboardingStatus} />
            <StatusStack title="Exit clearance" counts={d.clearanceStatus} />
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Resignations</h3>
              <ul className="flex flex-wrap gap-2">
                {Object.keys(RESIGNATION_STATUS).map((k) => (
                  <li key={k} className="inline-flex items-center gap-1.5">
                    <ResignationStatusChip status={k} />
                    <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{d.resignationStatus?.[k] || 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          </ChartCard>

          <ChartCard title="Onboarding completion by department" subtitle="Average checklist progress per department." bodyClass="px-5 pb-5 pt-1">
            {!depts.length ? (
              <ChartEmpty>No onboarding checklists yet.</ChartEmpty>
            ) : (
              <ul className="space-y-3">
                {depts.map((r) => (
                  <li key={r.department} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-slate-800 dark:text-slate-100">{r.department}</span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-white">{r.averageProgress}%</span> · {r.completed} of {r.total} completed
                      </span>
                    </div>
                    <Meter value={r.averageProgress} label={`${r.department} average progress`} />
                  </li>
                ))}
              </ul>
            )}
          </ChartCard>
        </div>
      </Section>

      <Section title="Needs attention" subtitle="Exits coming up and tasks that slipped.">
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard title="Upcoming exits" subtitle="Last working day in the next 30 days. Open one to see its clearance." bodyClass="px-2 pb-3">
            {!upcoming.length ? (
              <ChartEmpty>No exits in the next 30 days.</ChartEmpty>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {upcoming.map((x) => {
                  const due = dueInfo(x.lastWorkingDay);
                  return (
                    <li key={x.checklistId}>
                      <button type="button" className={rowBtnCls} onClick={() => navigate(`/offboarding?open=${x.checklistId}`)}>
                        <div className="min-w-0 flex-1">
                          <PersonCell employee={x.employee} size="sm" sub={[x.employee?.employeeCode, x.employee?.department].filter(Boolean).join(' · ') || undefined} />
                        </div>
                        <div className="hidden w-28 shrink-0 space-y-1 sm:block">
                          <p className="text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{x.progressPercent || 0}% cleared</p>
                          <Meter value={x.progressPercent || 0} label="Clearance progress" />
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Chip meta={{ label: due.tone === 'slate' ? fmtDate(x.lastWorkingDay) : due.label.replace('Due', 'Leaves'), tone: due.tone }} />
                          <Chip meta={{ label: x.exitType === 'termination' ? 'Termination' : 'Resignation', tone: x.exitType === 'termination' ? 'rose' : 'violet' }} />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </ChartCard>

          <ChartCard title="Overdue tasks" subtitle={`The ${overdue.length} most overdue open tasks.`} bodyClass="px-2 pb-3">
            {!overdue.length ? (
              <ChartEmpty>Nothing overdue. Every open task is on time.</ChartEmpty>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {overdue.map((x) => (
                  <li key={x.taskId}>
                    <Link to={x.checklistType === 'offboarding' ? '/offboarding' : '/onboarding'} className={rowBtnCls}>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{x.title}</p>
                        <PersonCell employee={x.employee} size="sm" sub={`${x.checklistType === 'offboarding' ? 'Exit clearance' : 'Onboarding'} · owner: ${ASSIGNEES[x.roleAssignee] || x.roleAssignee}`} />
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Chip meta={dueInfo(x.dueDate)} />
                        <CategoryChip category={x.category} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </ChartCard>
        </div>
      </Section>

      {ei && (
        <Section title="Exit interview sentiment" subtitle={`Based on ${ei.count} interview${ei.count === 1 ? '' : 's'}. Visible to HR only.`}>
          {!ei.count ? (
            <div className={`${cardCls} p-2`}>
              <ChartEmpty>No exit interviews yet. Ratings appear once leavers submit theirs.</ChartEmpty>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_300px]">
              <ChartCard title="Average ratings" subtitle="1 is poor, 5 is excellent.">
                <div className="h-60">
                  <ResponsiveContainer>
                    <BarChart data={ratings} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
                      <XAxis type="number" domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} {...axisProps(t)} />
                      <YAxis type="category" dataKey="name" width={120} {...axisProps(t)} />
                      <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => `${Number(v).toFixed(1)} / 5`} />} />
                      <Bar dataKey="average" name="Average" fill={t.series[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
              <ChartCard title="Would recommend us" subtitle="Leavers who would recommend the company.">
                <RadialGauge value={ei.recommendPercent} label="Would recommend" caption={`${ei.count} interview${ei.count === 1 ? '' : 's'}`} bands={{ good: 70, warning: 40 }} />
              </ChartCard>
            </div>
          )}
        </Section>
      )}

      <Explainer title="How this works">
        <p>A joiner is anyone whose joining date falls in the month. A leaver is anyone with an exit clearance whose last working day falls in the month.</p>
        <p>Overdue tasks are open checklist tasks past their due date, on onboarding checklists and exit clearances that are not cancelled.</p>
        <p>Department managers see their own department, the departments they head and their direct reports. HR sees everyone.</p>
        <p>Exit interview ratings are confidential and shown to HR only.</p>
      </Explainer>
    </div>
  );
}

export default LifecycleDashboardPage;
