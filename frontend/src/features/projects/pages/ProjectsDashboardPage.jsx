/**
 * @file ProjectsDashboardPage.jsx
 * @description Projects analytics: KPI row, task stages, workload, timesheet hours, milestone pacing,
 * high-risk tasks and the portfolio table. Every number comes from GET /projects/analytics/dashboard,
 * scoped by the backend to what the user may see.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Table2, Upload, RefreshCw, Building2, FolderKanban, Target, Gauge, CheckCircle2,
  AlertTriangle, Clock, Timer, ClipboardCheck, ShieldCheck, BarChart3, Wallet, AlertCircle
} from 'lucide-react';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { btn, inputCls, cardCls, CountUp, StaggerList, StaggerItem, Progress } from '../../../components/common/kit.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { useGetProjectsDashboardQuery } from '../projectsAnalyticsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { ProjectImportModal } from '../components/ProjectImportModal.jsx';
import { useProjectAccess, PROJECT_STATUS, Chip, pct, hrs } from '../components/projectParts.jsx';
import { Stat, Empty, Tabs, fmtDate } from '../../recruitment/components/recruitmentParts.jsx';
import { StageChart, WorkloadChart, HoursPanel, MilestonePanel, RiskPanel, ProjectStatusPanel } from '../components/dashboardCharts.jsx';
import { Select } from '../../../components/common/Select.jsx';

// Backend windows: 7d, 30d, quarter = 90 days, year = 365 days (analytics.service.js)
const TIMEFRAMES = [
  { value: '7d', label: '7 days', long: 'last 7 days' },
  { value: '30d', label: '30 days', long: 'last 30 days' },
  { value: 'quarter', label: '90 days', long: 'last 90 days' },
  { value: 'year', label: '12 months', long: 'last 12 months' }
];

export default function ProjectsDashboardPage() {
  const navigate = useNavigate();
  const access = useProjectAccess();
  const { can } = usePermission();
  const canViewTasks = can('task.view');
  const canImport = access.canImportProjects || access.canImportTasks;
  const canPickDept = access.projectsCompanyWide;

  const [timeframe, setTimeframe] = useState('30d');
  const [department, setDepartment] = useState('');
  const [view, setView] = useState('overview');
  const [isImportOpen, setIsImportOpen] = useState(false);

  const { data: deptData } = useGetDepartmentsQuery({ limit: 100 }, { skip: !canPickDept });
  const departments = deptData?.data || [];

  const { data, isLoading, isFetching, isError, error, refetch } = useGetProjectsDashboardQuery({
    timeframe,
    departmentId: canPickDept && department ? department : undefined
  });

  if (isLoading) return <ScreenSkeleton />;

  const { health = {}, velocity = {}, workload = {}, milestones = {}, riskRadar = {}, hours = {}, projects = [] } = data?.data || {};
  const tf = TIMEFRAMES.find((t) => t.value === timeframe);
  const openProject = canViewTasks ? (id) => navigate(`/projects/tasks?projectId=${id}`) : undefined;

  const links = [
    access.canLogTime && { to: '/timesheets/my', label: 'My timesheet', icon: Timer },
    access.canApproveTime && { to: '/timesheets/approvals', label: 'Approvals', icon: ClipboardCheck },
    access.canSeeCompliance && { to: '/timesheets/compliance', label: 'Compliance', icon: ShieldCheck },
    access.canSeeUtilization && { to: '/reports/utilization', label: 'Utilization', icon: BarChart3 },
    access.canSeeProfitability && { to: '/reports/profitability', label: 'Profitability', icon: Wallet }
  ].filter(Boolean);

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="shrink-0">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <LayoutDashboard className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Projects analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Delivery, workload, hours and risk across the projects you can see.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {links.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={btn.quiet}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
            </Link>
          ))}
          {canImport && (
            <button type="button" onClick={() => setIsImportOpen(true)} className={btn.primary}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Import
            </button>
          )}
        </div>
      </header>

      {/* Filters: one row above the charts */}
      <div className={`${cardCls} flex flex-wrap items-center gap-3 p-3`}>
        <Tabs label="Timeframe" tabs={TIMEFRAMES} value={timeframe} onChange={setTimeframe} />
        {canPickDept && departments.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Department</span>
            <Select value={department} onChange={(e) => setDepartment(e.target.value)} className={`${inputCls} h-9 w-auto min-w-44 text-xs`}>
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>{d.name}</option>
              ))}
            </Select>
          </label>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Tabs
            label="Dashboard view"
            tabs={[
              { value: 'overview', label: 'Overview', icon: LayoutDashboard },
              { value: 'projects', label: 'Projects', icon: Table2, count: projects.length }
            ]}
            value={view}
            onChange={setView}
          />
          <button type="button" onClick={() => refetch()} disabled={isFetching} className={btn.quiet} aria-label="Refresh data">
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {isError ? (
        <Empty
          icon={AlertCircle}
          title="Could not load the dashboard"
          action={<button type="button" onClick={() => refetch()} className={btn.quiet}>Try again</button>}
        >
          {error?.data?.message || 'Check your connection and try again.'}
        </Empty>
      ) : view === 'overview' ? (
        <StaggerList as="div" key={`${timeframe}-${department}`} className="space-y-5">
          <StaggerItem as="div" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Stat icon={FolderKanban} tone="emerald" label="Projects" value={<CountUp value={health.totalProjects} />} hint={`${health.activeProjectsCount || 0} open`} />
            <Stat
              icon={Target}
              tone="blue"
              label="On-time delivery"
              value={health.onTimeDeliveryRate == null ? '—' : <CountUp value={health.onTimeDeliveryRate} format={(v) => `${v}%`} />}
              hint={health.onTimeDeliveryRate == null ? 'No completed projects yet' : 'Of completed projects'}
            />
            <Stat icon={Gauge} tone="slate" label="Avg progress" value={<CountUp value={health.avgProgress} format={(v) => `${v}%`} />} hint="Open projects" />
            <Stat icon={CheckCircle2} tone="emerald" label="Tasks completed" value={<CountUp value={velocity.completedInTimeframe} />} hint={`In the ${tf.long}`} />
            <Stat icon={AlertTriangle} tone={velocity.overdueCount ? 'rose' : 'slate'} label="Overdue tasks" value={<CountUp value={velocity.overdueCount} />} hint={`${milestones.overdueMilestones || 0} overdue milestones`} />
            <Stat icon={Clock} tone="blue" label="Hours logged" value={hrs(hours.loggedInTimeframe || 0)} hint={`In the ${tf.long} · ${hrs(hours.totalLoggedHours || 0)} in all`} />
          </StaggerItem>

          <StaggerItem as="div" className="grid gap-5 lg:grid-cols-2">
            <StageChart velocity={velocity} timeframeLabel={tf.long} />
            <WorkloadChart workload={workload} />
          </StaggerItem>

          <StaggerItem as="div" className="grid gap-5 lg:grid-cols-2">
            <HoursPanel hours={hours} timeframeLabel={tf.long} />
            <MilestonePanel milestones={milestones} onOpenProject={openProject} />
          </StaggerItem>

          <StaggerItem as="div" className="grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2"><RiskPanel riskRadar={riskRadar} onOpenProject={openProject} /></div>
            <ProjectStatusPanel health={health} />
          </StaggerItem>
        </StaggerList>
      ) : (
        <ProjectsTable projects={projects} showBudget={access.canManageProjects} onOpenProject={openProject} />
      )}

      {canImport && (
        <ProjectImportModal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          canImportProjects={access.canImportProjects}
          canImportTasks={access.canImportTasks}
        />
      )}
    </div>
  );
}

function ProjectsTable({ projects, showBudget, onOpenProject }) {
  if (projects.length === 0) {
    return <Empty icon={FolderKanban} title="No projects in this view">Change the department filter, or create a project from the Projects page.</Empty>;
  }
  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Project</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Department / team</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Progress</th>
              {showBudget && <th scope="col" className="px-4 py-2.5 text-right font-semibold">Budget</th>}
              <th scope="col" className="px-4 py-2.5 font-semibold">Schedule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {projects.map((p) => (
              <tr key={p._id} className="hover:bg-slate-50/60 dark:hover:bg-[#13221B]/60">
                <td className="px-4 py-3">
                  {onOpenProject ? (
                    <button type="button" onClick={() => onOpenProject(p._id)} className="text-left font-semibold text-slate-900 hover:text-[#00C471] dark:text-white cursor-pointer">{p.name}</button>
                  ) : (
                    <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                  )}
                  <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">{p.code}</span>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {p.department || '—'}
                  {p.team && <span className="block text-[11px] text-slate-500 dark:text-slate-400">{p.team}</span>}
                </td>
                <td className="px-4 py-3"><Chip meta={PROJECT_STATUS[p.status] || { label: p.status, tone: 'slate' }} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Progress value={p.progress} className="w-20" label={`${p.name} progress`} />
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">{pct(p.progress || 0)}</span>
                  </div>
                </td>
                {showBudget && (
                  <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                    {p.budgetPaisa > 0 ? `PKR ${(p.budgetPaisa / 100).toLocaleString('en-PK')}` : '—'}
                  </td>
                )}
                <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                  {fmtDate(p.startDate)} → {p.endDate ? fmtDate(p.endDate) : 'Open-ended'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
