/**
 * @file dashboardCharts.jsx
 * @description Panels for the projects analytics dashboard. Every figure maps to a field of
 * GET /projects/analytics/dashboard (analytics.service.js); series colours come from SERIES in fixed order.
 */

import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { ListChecks, Users, Clock, Flag, Flame, ArrowRight } from 'lucide-react';
import { motionTokens } from '../../../lib/motion.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { Progress } from '../../../components/common/kit.jsx';
import { Panel } from '../../recruitment/components/recruitmentCharts.jsx';
import { Empty, fmtDate } from '../../recruitment/components/recruitmentParts.jsx';
import { TASK_STATUS, TASK_PRIORITY, PROJECT_STATUS, Chip, SERIES, pct, hrs } from './projectParts.jsx';

const useChart = () => {
  const dark = useIsDark();
  const reduce = useReducedMotion();
  return {
    dark,
    series: SERIES[dark ? 'dark' : 'light'],
    grid: dark ? '#1A3125' : '#f1f5f9',
    tick: { fontSize: 11, fill: dark ? '#94a3b8' : '#64748b' },
    anim: { isAnimationActive: !reduce, animationDuration: motionTokens.duration.slow * 1000 }
  };
};

function Tip({ active, payload, label, unit = '' }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-[#1A3125] dark:bg-[#0A110D]">
      {label != null && <p className="mb-1 font-semibold text-slate-900 dark:text-white">{label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey || p.name} className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} aria-hidden="true" />
          {p.name}: <span className="font-semibold tabular-nums">{p.value}{unit}</span>
        </p>
      ))}
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-1 text-xs text-slate-500 dark:text-slate-400">
      {items.map(([label, color]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" /> {label}
        </span>
      ))}
    </div>
  );
}

const Row = ({ label, value, children }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{value}</span>
    </div>
    {children}
  </div>
);

/* ------------------------------------------------------------ task stages */

export function StageChart({ velocity = {}, timeframeLabel }) {
  const c = useChart();
  const stages = velocity.stageDistribution || {};
  const data = Object.entries(TASK_STATUS).map(([k, m]) => ({ stage: m.label, count: stages[k] || 0 }));
  const total = velocity.totalTasks || 0;
  return (
    <Panel
      title="Tasks by stage"
      subtitle={`${total} tasks · ${velocity.completedInTimeframe || 0} completed in the ${timeframeLabel} · avg cycle ${velocity.avgCycleTimeDays || 0} days`}
    >
      {total === 0 ? (
        <div className="px-5 pb-5"><Empty icon={ListChecks} title="No tasks yet">Add tasks to a project to see how work moves through each stage.</Empty></div>
      ) : (
        <div className="h-60 px-2 pb-3" role="img" aria-label={data.map((d) => `${d.stage} ${d.count}`).join(', ')}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke={c.grid} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={c.tick} />
              <YAxis type="category" dataKey="stage" tickLine={false} axisLine={false} width={84} tick={c.tick} />
              <Tooltip content={<Tip />} cursor={{ fill: c.dark ? '#13221B' : '#f8fafc' }} />
              <Bar dataKey="count" name="Tasks" fill={c.series[0]} radius={[0, 4, 4, 0]} barSize={14} {...c.anim} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/* --------------------------------------------------------------- workload */

export function WorkloadChart({ workload = {} }) {
  const c = useChart();
  const members = (workload.members || []).slice(0, 8);
  const data = members.map((m) => ({
    name: m.name,
    'High or urgent': m.urgentTasksCount,
    Other: Math.max(0, m.activeTasksCount - m.urgentTasksCount)
  }));
  return (
    <Panel
      title="Workload per person"
      subtitle={`Open tasks per assignee · ${workload.overloadedCount || 0} overloaded (over 5), ${workload.balancedCount || 0} balanced, ${workload.underAllocatedCount || 0} with 1 or fewer`}
    >
      {data.length === 0 ? (
        <div className="px-5 pb-5"><Empty icon={Users} title="No open assignments">Assign people to open tasks to see who carries the load.</Empty></div>
      ) : (
        <>
          <Legend items={[['High or urgent', c.series[2]], ['Other', c.series[0]]]} />
          <div className="px-2 pb-3" style={{ height: 40 + data.length * 30 }} role="img" aria-label={members.map((m) => `${m.name} ${m.activeTasksCount} open tasks`).join(', ')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={c.grid} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={c.tick} />
                <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={110} tick={c.tick} />
                <Tooltip content={<Tip />} cursor={{ fill: c.dark ? '#13221B' : '#f8fafc' }} />
                <Bar dataKey="High or urgent" stackId="a" fill={c.series[2]} barSize={14} {...c.anim} />
                <Bar dataKey="Other" stackId="a" fill={c.series[0]} radius={[0, 4, 4, 0]} barSize={14} {...c.anim} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ hours */

export function HoursPanel({ hours = {}, timeframeLabel }) {
  const c = useChart();
  const total = hours.totalLoggedHours || 0;
  const split = [
    { name: 'Billable', value: hours.billableHours || 0, fill: c.series[0] },
    { name: 'Non-billable', value: hours.nonBillableHours || 0, fill: c.series[1] }
  ];
  return (
    <Panel title="Timesheet hours" subtitle="Approved timesheets only; drafts and pending entries are not counted.">
      {total === 0 && !hours.totalEstimatedHours ? (
        <div className="px-5 pb-5"><Empty icon={Clock} title="No approved hours yet">Hours show here once timesheet entries are approved.</Empty></div>
      ) : (
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-[150px_1fr] sm:items-center">
          <div className="relative h-36" role="img" aria-label={`Billable ${hrs(split[0].value)}, non-billable ${hrs(split[1].value)}`}>
            {total > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={split} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" {...c.anim}>
                    {split.map((s) => <Cell key={s.name} fill={s.fill} />)}
                  </Pie>
                  <Tooltip content={<Tip unit="h" />} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="grid h-full place-items-center rounded-full border-8 border-slate-100 dark:border-[#1A3125]" />
            )}
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{hrs(total)}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">logged</p>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex gap-4 text-xs text-slate-500 dark:text-slate-400">
              {split.map((s) => (
                <span key={s.name} className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: s.fill }} aria-hidden="true" /> {s.name} <b className="tabular-nums text-slate-800 dark:text-slate-100">{hrs(s.value)}</b>
                </span>
              ))}
            </div>
            <Row label={`Logged in the ${timeframeLabel}`} value={`${hrs(hours.loggedInTimeframe || 0)} of ${hrs(total)}`}>
              <Progress value={total ? ((hours.loggedInTimeframe || 0) / total) * 100 : 0} tone="blue" label="Share of hours logged in the selected period" />
            </Row>
            <Row label="Logged against estimate" value={`${hrs(total)} of ${hrs(hours.totalEstimatedHours || 0)} · ${hours.totalEstimatedHours ? pct(hours.utilizationRate) : '—'}`}>
              <Progress value={hours.utilizationRate || 0} label="Logged hours as a share of estimated hours" />
            </Row>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {(hours.varianceHours || 0) < 0
                ? <span className="font-semibold text-rose-600 dark:text-rose-300">{hrs(Math.abs(hours.varianceHours))} over estimate</span>
                : <>{hrs(hours.varianceHours || 0)} of estimate left</>}
            </p>
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------- milestones */

const MILESTONE_STATUS = {
  pending: { label: 'Pending', tone: 'slate' },
  in_progress: { label: 'In progress', tone: 'blue' },
  achieved: { label: 'Achieved', tone: 'emerald' },
  missed: { label: 'Missed', tone: 'rose' }
};

export function MilestonePanel({ milestones = {}, onOpenProject }) {
  const total = milestones.totalMilestones || 0;
  const dist = milestones.statusDistribution || {};
  const upcoming = milestones.upcomingMilestones || [];
  return (
    <Panel title="Milestone pacing" subtitle="Achieved, or not yet past their due date, as a share of all milestones.">
      {total === 0 ? (
        <div className="px-5 pb-5"><Empty icon={Flag} title="No milestones yet">Add milestones to a project to track whether it is on pace.</Empty></div>
      ) : (
        <div className="space-y-4 px-5 pb-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
              <p className="text-xs text-slate-500 dark:text-slate-400">On pace</p>
              <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{pct(milestones.pacingScore)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
              <p className="text-xs text-slate-500 dark:text-slate-400">Overdue</p>
              <p className={`text-xl font-bold tabular-nums ${milestones.overdueMilestones ? 'text-rose-600 dark:text-rose-300' : 'text-slate-900 dark:text-white'}`}>{milestones.overdueMilestones || 0}</p>
            </div>
          </div>
          <div className="space-y-2">
            {Object.entries(MILESTONE_STATUS).map(([k, m]) => (
              <div key={k} className="grid grid-cols-[96px_1fr_28px] items-center gap-2">
                <Chip meta={m} />
                <Progress value={((dist[k] || 0) / total) * 100} tone={k === 'missed' ? 'orange' : k === 'achieved' ? 'emerald' : 'blue'} label={`${m.label} milestones`} />
                <span className="text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{dist[k] || 0}</span>
              </div>
            ))}
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Due in the next 14 days</p>
            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Nothing due in the next 14 days.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {upcoming.map((m) => {
                  const pid = m.projectId?._id || m.projectId;
                  const body = (
                    <>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium text-slate-800 dark:text-slate-100">{m.name}</span>
                        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{m.projectId?.name || m.projectId?.code || 'Project'}</span>
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{fmtDate(m.dueDate)}</span>
                    </>
                  );
                  return (
                    <li key={m._id}>
                      {onOpenProject && pid ? (
                        <button type="button" onClick={() => onOpenProject(pid)} className="flex w-full items-center justify-between gap-3 rounded-md py-2 text-left hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer">{body}</button>
                      ) : (
                        <div className="flex items-center justify-between gap-3 py-2">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------- risk */

export function RiskPanel({ riskRadar = {}, onOpenProject }) {
  const buckets = [
    ['Overdue', riskRadar.overdueCount, 'rose'],
    ['Under 24h', riskRadar.criticalCount, 'amber'],
    ['24 to 48h', riskRadar.highRiskCount, 'amber'],
    ['2 to 7 days', riskRadar.upcomingCount, 'slate']
  ];
  const items = riskRadar.topRiskItems || [];
  return (
    <Panel title="High-risk tasks" subtitle={`${riskRadar.totalRiskTasks || 0} open high or urgent tasks, grouped by how close their due date is.`}>
      <div className="space-y-4 px-5 pb-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {buckets.map(([label, n, tone]) => (
            <div key={label} className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#0A110D]">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
              <p className={`text-lg font-bold tabular-nums ${n && tone === 'rose' ? 'text-rose-600 dark:text-rose-300' : n && tone === 'amber' ? 'text-amber-600 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>{n || 0}</p>
            </div>
          ))}
        </div>
        {items.length === 0 ? (
          <Empty icon={Flame} title="Nothing urgent">No high or urgent task is overdue or due in the next 48 hours.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {items.map((t) => {
              const late = t.dueDate && new Date(t.dueDate) < new Date();
              const body = (
                <>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <Chip meta={TASK_PRIORITY[t.priority]} />
                      <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">{t.title}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">{t.taskCode} · {TASK_STATUS[t.status]?.label || t.status}</span>
                  </span>
                  <span className={`shrink-0 text-[11px] font-semibold tabular-nums ${late ? 'text-rose-600 dark:text-rose-300' : 'text-amber-600 dark:text-amber-300'}`}>
                    {late ? 'Overdue · ' : 'Due '}{fmtDate(t.dueDate)}
                  </span>
                </>
              );
              return (
                <li key={t._id}>
                  {onOpenProject && t.projectId ? (
                    <button type="button" onClick={() => onOpenProject(t.projectId?._id || t.projectId)} className="group flex w-full items-center justify-between gap-3 rounded-md py-2 text-left hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer">
                      {body}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-3 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Panel>
  );
}

/* --------------------------------------------------------- project status */

export function ProjectStatusPanel({ health = {} }) {
  const total = health.totalProjects || 0;
  const dist = health.statusDistribution || {};
  const rows = Object.entries(PROJECT_STATUS).filter(([k]) => dist[k]);
  return (
    <Panel title="Projects by status" subtitle={`${health.activeProjectsCount || 0} open · average progress ${pct(health.avgProgress)}`}>
      <div className="space-y-2 px-5 pb-5">
        {rows.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No projects in this view.</p>
        ) : (
          rows.map(([k, m]) => (
            <div key={k} className="grid grid-cols-[96px_1fr_28px] items-center gap-2">
              <Chip meta={m} />
              <Progress value={(dist[k] / total) * 100} tone="blue" label={`${m.label} projects`} />
              <span className="text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{dist[k]}</span>
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}
