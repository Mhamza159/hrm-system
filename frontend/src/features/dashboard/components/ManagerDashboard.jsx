/**
 * @file ManagerDashboard.jsx
 * @description Department Manager Team Overview Dashboard (own team only), laid out per UI-REFERENCE §5.
 *
 * Row 1: 4 stat cards. Row 2: team attendance donut, 7-day trend, team activity.
 * Row 3: pending approvals, team deadlines, team members with today's status.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { Users, CalendarCheck2, ClipboardCheck, Clock, AlertCircle, Users2 } from 'lucide-react';
import { useGetManagerDashboardQuery } from '../dashboardApi.js';
import { useDashboardLiveRefresh, SUPERVISOR_EVENTS } from '../hooks/useDashboardLiveRefresh.js';
import { StatCard } from './widgets/StatCard.jsx';
import { DashboardCard } from './widgets/DashboardCard.jsx';
import { AttendanceDonut } from './widgets/AttendanceDonut.jsx';
import { AttendanceChart } from './widgets/AttendanceChart.jsx';
import { PendingList } from './widgets/PendingList.jsx';
import { RecentActivityCard } from './widgets/RecentActivityCard.jsx';
import { UpcomingDeadlinesCard } from './widgets/UpcomingDeadlinesCard.jsx';
import { PersonRow } from '../../../components/common/Person.jsx';
import { DashboardSkeleton } from './DashboardSkeleton.jsx';

// DESIGN.md §4 badge colours (light + dark) for the member's status today.
const STATUS_BADGE = {
  present: { label: 'Present', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400' },
  late: { label: 'Late', cls: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400' },
  absent: { label: 'Absent', cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400' },
  on_leave: { label: 'On Leave', cls: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-400' },
  half_day: { label: 'Half Day', cls: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800/60 dark:bg-cyan-950/40 dark:text-cyan-400' },
  not_marked: { label: 'Not marked', cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300' },
};

const PROJECT_STATUS = {
  draft: { label: 'Draft', cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300' },
  planning: { label: 'Planning', cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-400' },
  active: { label: 'Active', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400' },
  in_progress: { label: 'In progress', cls: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-400' },
  on_hold: { label: 'On hold', cls: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-400' },
};

const formatDue = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'No end date');

function EmptyRow({ children }) {
  return <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">{children}</p>;
}

function AssignedTeamsList({ teams }) {
  if (teams.length === 0) return <EmptyRow>You don't lead or belong to any team yet.</EmptyRow>;
  return (
    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-[#1A3125]">
      {teams.map((t) => (
        <li key={t._id}>
          <Link
            to={`/projects/teams/${t._id}`}
            className="flex items-center gap-3 rounded-lg py-3 hover:bg-slate-50 dark:hover:bg-[#13221B]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
              <Users2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {t.name} <span className="font-mono text-xs font-normal text-slate-400">{t.code}</span>
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {[t.department, t.myRole === 'Team Leader' ? null : t.leaderName && `Lead: ${t.leaderName}`].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <div className="shrink-0 text-end">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                {t.myRole}
              </span>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AssignedProjectsList({ projects }) {
  if (projects.length === 0) return <EmptyRow>No live projects you manage or work on.</EmptyRow>;
  return (
    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-[#1A3125]">
      {projects.map((p) => {
        const badge = PROJECT_STATUS[p.status] || PROJECT_STATUS.draft;
        const progress = Math.max(0, Math.min(100, p.progress || 0));
        return (
          <li key={p._id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{p.name}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {[p.myRole, p.teamName, `Due ${formatDue(p.endDate)}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
                <div className="h-full rounded-full bg-[#00C471]" style={{ width: `${progress}%` }} />
              </div>
              <span className="w-9 text-end font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{progress}%</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ManagerDashboard() {
  const { data: response, isLoading, error, refetch } = useGetManagerDashboardQuery(undefined, { pollingInterval: 60000 });
  useDashboardLiveRefresh({ events: SUPERVISOR_EVENTS });
  const data = response?.data;

  if (isLoading) {
    return <DashboardSkeleton variant="manager" message="Loading team roster, attendance trends & approvals..." />;
  }

  // DESIGN.md §6F: subtle destructive hairline card with a readable message and Retry.
  if (error) {
    return (
      <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/50 dark:bg-rose-950/20">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" aria-hidden="true" />
        <h4 className="text-sm font-semibold text-rose-700 dark:text-rose-400">Failed to load team dashboard</h4>
        <p className="text-xs text-slate-500 dark:text-slate-400">{error?.data?.message || 'Server error occurred during aggregation.'}</p>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-2 rounded-lg bg-[#00C471] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#049856]"
        >
          Retry
        </button>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const trend = data?.attendanceTrend || [];
  const members = data?.teamMembers || [];
  const leaves = data?.pendingApprovals || [];
  const corrections = data?.pendingCorrections || [];
  const wfh = data?.pendingWFH || [];
  // Real per-day series only; StatCard hides the sparkline below 2 points.
  const presentSeries = trend.map((d) => (Number(d.present) || 0) + (Number(d.late) || 0));

  return (
    <div className="space-y-6">
      {/* Row 1: KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Team Size"
          value={kpis.teamCount || 0}
          sub="Reports & department"
          icon={Users}
        />
        <StatCard
          label="Team Present"
          value={kpis.todayPresent || 0}
          sub={`${kpis.todayLate || 0} late · ${kpis.todayOnLeave || 0} on leave`}
          subTone={kpis.todayLate ? 'amber' : 'muted'}
          icon={CalendarCheck2}
          series={presentSeries}
        />
        <StatCard
          label="Team Approvals"
          value={kpis.pendingApprovals || 0}
          sub={`${leaves.length} leave · ${corrections.length} corr · ${wfh.length} WFH · expense`}
          subTone={kpis.pendingApprovals ? 'amber' : 'muted'}
          icon={ClipboardCheck}
        />
        <StatCard
          label="Team Overtime"
          value={`${kpis.teamOvertimeHours || 0}h`}
          sub="Approved, this month"
          icon={Clock}
        />
      </div>

      {/* Row 2: attendance, trend, activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <AttendanceDonut breakdown={data?.todayBreakdown} title="Team Attendance" />
        <DashboardCard title="Team 7-Day Trend" live>
          <AttendanceChart data={trend} />
        </DashboardCard>
        <RecentActivityCard title="Team Activity" items={data?.recentActivity || []} showViewAll={false} />
      </div>

      {/* Row 3: approvals, deadlines, members */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <DashboardCard title="Pending Approvals" live>
          <PendingList leaves={leaves} corrections={corrections} wfh={wfh} onRefresh={refetch} />
        </DashboardCard>
        <UpcomingDeadlinesCard title="Team Deadlines" items={data?.upcomingDeadlines || []} />
        <DashboardCard title="Team Members" live>
          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-[#1A3125]">
            {members.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No team members assigned under your reporting line or department yet.
              </p>
            ) : (
              members.map((m) => {
                const badge = STATUS_BADGE[m.todayStatus] || STATUS_BADGE.not_marked;
                return (
                  <PersonRow
                    key={m._id}
                    person={m}
                    size="sm"
                    className="py-3 first:pt-0 last:pb-0"
                    trailing={
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>{badge.label}</span>
                    }
                  />
                );
              })
            )}
          </div>
        </DashboardCard>
      </div>

      {/* Row 4: project-module assignments (separate from the reporting-line team above) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DashboardCard title="My Teams & Squads" action={{ label: 'View all', to: '/projects/teams' }}>
          <AssignedTeamsList teams={data?.assignedTeams || []} />
        </DashboardCard>
        <DashboardCard title="My Projects" action={{ label: 'View all', to: '/projects' }}>
          <AssignedProjectsList projects={data?.managedProjects || []} />
        </DashboardCard>
      </div>
    </div>
  );
}
