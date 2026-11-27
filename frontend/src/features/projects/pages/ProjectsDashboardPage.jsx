/**
 * @file ProjectsDashboardPage.jsx
 * @description Executive Analytical Intelligence & Portfolio Console for Module M22.
 * 
 * SPECIFICATION & CAPABILITIES:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-22)
 * - Design: Elvara Emerald / Linear Dark Craft with high-density Bento-grid widgets & Dense KPI Table.
 * - 6 Executive Widgets with interactive drill-down navigation:
 *   1. Project Health & Status Breakdown (hero circular delivery ring & status pills)
 *   2. Task Velocity & Completion Rollup (stage distribution & cycle time)
 *   3. Resource Workload & Capacity Heatmap (overloaded warnings & assignee cards)
 *   4. Milestone Achievement Rate (pacing score & imminent milestones)
 *   5. Priority Risk Radar (proximity matrix & top risk items)
 *   6. Hours & Workload Estimation (strict approved timesheets only & billable split)
 * - Master High-Density Charters Table with Department, Team, and PKR Budgeting.
 * - Data Exchange: Scoped Multi-Format Export & Validated Bulk Import Modals.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Table as TableIcon,
  Download,
  Upload,
  Clock,
  AlertTriangle,
  Users,
  Flag,
  Flame,
  Layers,
  Zap,
  RefreshCw,
  Building2,
  ExternalLink
} from 'lucide-react';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { useGetProjectsDashboardQuery } from '../projectsAnalyticsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { ProjectExportModal } from '../components/ProjectExportModal.jsx';
import { ProjectImportModal } from '../components/ProjectImportModal.jsx';

export default function ProjectsDashboardPage() {
  const navigate = useNavigate();
  const [timeframe, setTimeframe] = useState('30d');
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [activeView, setActiveView] = useState('bento'); // 'bento' | 'table'
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Departments for optional executive filtering
  const { data: deptData } = useGetDepartmentsQuery({ limit: 100 });
  const departments = deptData?.data || [];

  const { data, isLoading, isFetching, refetch } = useGetProjectsDashboardQuery({
    timeframe,
    departmentId: selectedDepartment || undefined
  });

  const metrics = data?.data;

  if (isLoading) {
    return <ScreenSkeleton />;
  }

  const {
    health = {},
    velocity = {},
    workload = {},
    milestones = {},
    riskRadar = {},
    hours = {},
    projects = []
  } = metrics || {};

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shadow-xs">
              <LayoutDashboard className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Projects & Teams Intelligence Console
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 ml-11">
            Executive analytical oversight, task velocity rollup, resource capacity & milestone pacing
          </p>
        </div>

        {/* Global Controls & Actions */}
        <div className="flex items-center flex-wrap gap-2.5">
          {/* Department Filter (For Executive / Super Admin / HR scoping) */}
          {departments.length > 0 && (
            <div className="flex items-center rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#11131E] px-2.5 py-1 text-xs">
              <Building2 className="w-3.5 h-3.5 text-slate-400 mr-1.5 shrink-0" />
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="bg-transparent text-slate-700 dark:text-slate-200 focus:outline-hidden text-xs font-medium cursor-pointer"
              >
                <option value="" className="dark:bg-[#11131E]">All Departments</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id} className="dark:bg-[#11131E]">
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Timeframe Switcher */}
          <div className="flex items-center rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#11131E] p-1 text-xs font-semibold">
            {[
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'quarter', label: 'Quarter' },
              { id: 'year', label: 'Year' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeframe(t.id)}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  timeframe === t.id
                    ? 'bg-emerald-500 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* View Toggle */}
          <div className="flex items-center rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#11131E] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveView('bento')}
              className={`p-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeView === 'bento'
                  ? 'bg-slate-200 dark:bg-[#1E2235] text-emerald-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Visual Bento Grid"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bento Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('table')}
              className={`p-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeView === 'table'
                  ? 'bg-slate-200 dark:bg-[#1E2235] text-emerald-500'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Dense KPI Table"
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">KPI Table</span>
            </button>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-9 w-9 rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#11131E] text-slate-400 hover:text-emerald-500 transition flex items-center justify-center cursor-pointer disabled:opacity-50"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-emerald-500' : ''}`} />
          </button>

          {/* Export Trigger */}
          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="h-9 px-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500 hover:text-white transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Data</span>
          </button>

          {/* Bulk Import Trigger (Super Admin & HR Manager Only) */}
          <Can I="project.manage" a="Project">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer shadow-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Bulk Import</span>
            </button>
          </Can>
        </div>
      </div>

      {/* VIEW 1: VISUAL BENTO GRID */}
      {activeView === 'bento' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* --------------------------------------------------------------- */}
          {/* WIDGET 1: Project Health & Status Breakdown */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Project Health & Delivery
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 rounded-md border border-emerald-500/20 transition cursor-pointer flex items-center gap-1"
                >
                  <span>{health.totalProjects || 0} Total</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Delivery Rate Hero Ring */}
              <div
                onClick={() => navigate('/projects?status=completed')}
                className="flex items-center justify-between p-4 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] mb-4 hover:border-emerald-500/30 transition cursor-pointer group"
                title="View Completed Projects"
              >
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium group-hover:text-emerald-500 transition">
                    On-Time Delivery Rate
                  </div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                    {health.onTimeDeliveryRate || 100}%
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {health.avgProgress || 0}% avg active progress
                  </div>
                </div>
                <div className="w-14 h-14 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 flex items-center justify-center text-xs font-bold font-mono text-emerald-500 group-hover:scale-105 transition">
                  {health.onTimeDeliveryRate || 100}%
                </div>
              </div>

              {/* Status Breakdown Pills */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <button
                  type="button"
                  onClick={() => navigate('/projects?status=active')}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926] border border-slate-100 dark:border-[#1E2235] hover:border-emerald-500/40 hover:bg-emerald-500/5 transition cursor-pointer"
                  title="Filter Active Projects"
                >
                  <div className="text-[10px] text-slate-400">Active</div>
                  <div className="text-sm font-bold font-mono text-emerald-500">
                    {(health.statusDistribution?.active || 0) +
                      (health.statusDistribution?.in_progress || 0)}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/projects?status=completed')}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926] border border-slate-100 dark:border-[#1E2235] hover:border-cyan-500/40 hover:bg-cyan-500/5 transition cursor-pointer"
                  title="Filter Completed Projects"
                >
                  <div className="text-[10px] text-slate-400">Completed</div>
                  <div className="text-sm font-bold font-mono text-cyan-400">
                    {health.statusDistribution?.completed || 0}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/projects?status=planning')}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926] border border-slate-100 dark:border-[#1E2235] hover:border-amber-500/40 hover:bg-amber-500/5 transition cursor-pointer"
                  title="Filter Planning / Hold Projects"
                >
                  <div className="text-[10px] text-slate-400">Planning/Hold</div>
                  <div className="text-sm font-bold font-mono text-amber-400">
                    {(health.statusDistribution?.planning || 0) +
                      (health.statusDistribution?.on_hold || 0)}
                  </div>
                </button>
              </div>
            </div>

            {/* Progress Bar Footer */}
            <div
              onClick={() => navigate('/projects')}
              className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] hover:opacity-80 transition cursor-pointer"
              title="Inspect Projects Portfolio"
            >
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Active Progress</span>
                <span className="font-semibold text-slate-200 font-mono">{health.avgProgress || 0}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 dark:bg-[#1E2235] rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${health.avgProgress || 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* WIDGET 2: Task Velocity & Completion Rollup */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
                    <Zap className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Task Velocity & Throughput
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/tasks')}
                  className="text-[11px] font-semibold text-cyan-500 bg-cyan-500/10 hover:bg-cyan-500/20 px-2 py-0.5 rounded-md border border-cyan-500/20 transition cursor-pointer flex items-center gap-1"
                >
                  <span>{velocity.totalTasks || 0} Tasks</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Metrics Highlights */}
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div
                  onClick={() => navigate('/tasks?status=completed')}
                  className="p-3.5 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] hover:border-emerald-500/30 transition cursor-pointer"
                  title="View Completed Tasks"
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                    Closed in {timeframe}
                  </div>
                  <div className="text-xl font-black text-emerald-500 mt-1 font-mono">
                    {velocity.completedInTimeframe || 0}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Resolved tasks</div>
                </div>

                <div
                  onClick={() => navigate('/tasks?status=overdue')}
                  className="p-3.5 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] hover:border-rose-500/30 transition cursor-pointer"
                  title="View Overdue Tasks"
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                    Overdue Count
                  </div>
                  <div
                    className={`text-xl font-black mt-1 font-mono ${
                      velocity.overdueCount > 0 ? 'text-rose-500' : 'text-slate-400'
                    }`}
                  >
                    {velocity.overdueCount || 0}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Past due deadline</div>
                </div>
              </div>

              {/* Stage Distribution Breakdown */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                  <span onClick={() => navigate('/tasks?status=todo')} className="hover:text-slate-200 cursor-pointer">
                    To Do: {velocity.stageDistribution?.todo || 0}
                  </span>
                  <span onClick={() => navigate('/tasks?status=in_progress')} className="hover:text-amber-400 cursor-pointer">
                    Prog: {velocity.stageDistribution?.in_progress || 0}
                  </span>
                  <span onClick={() => navigate('/tasks?status=review')} className="hover:text-cyan-400 cursor-pointer">
                    Rev: {velocity.stageDistribution?.review || 0}
                  </span>
                  <span onClick={() => navigate('/tasks?status=completed')} className="text-emerald-500 hover:underline cursor-pointer">
                    Done: {velocity.stageDistribution?.completed || 0}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 dark:bg-[#1E2235] rounded-full overflow-hidden flex">
                  <div
                    onClick={() => navigate('/tasks?status=todo')}
                    className="h-full bg-slate-500 hover:opacity-80 transition cursor-pointer"
                    title={`To Do: ${velocity.stageDistribution?.todo || 0}`}
                    style={{
                      width: `${
                        velocity.totalTasks
                          ? ((velocity.stageDistribution?.todo || 0) / velocity.totalTasks) * 100
                          : 0
                      }%`
                    }}
                  />
                  <div
                    onClick={() => navigate('/tasks?status=in_progress')}
                    className="h-full bg-amber-500 hover:opacity-80 transition cursor-pointer"
                    title={`In Progress: ${velocity.stageDistribution?.in_progress || 0}`}
                    style={{
                      width: `${
                        velocity.totalTasks
                          ? ((velocity.stageDistribution?.in_progress || 0) /
                              velocity.totalTasks) *
                            100
                          : 0
                      }%`
                    }}
                  />
                  <div
                    onClick={() => navigate('/tasks?status=review')}
                    className="h-full bg-cyan-500 hover:opacity-80 transition cursor-pointer"
                    title={`Review: ${velocity.stageDistribution?.review || 0}`}
                    style={{
                      width: `${
                        velocity.totalTasks
                          ? ((velocity.stageDistribution?.review || 0) / velocity.totalTasks) * 100
                          : 0
                      }%`
                    }}
                  />
                  <div
                    onClick={() => navigate('/tasks?status=completed')}
                    className="h-full bg-emerald-500 hover:opacity-80 transition cursor-pointer"
                    title={`Done: ${velocity.stageDistribution?.completed || 0}`}
                    style={{
                      width: `${
                        velocity.totalTasks
                          ? ((velocity.stageDistribution?.completed || 0) / velocity.totalTasks) *
                            100
                          : 0
                      }%`
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] flex items-center justify-between text-xs text-slate-400">
              <span>Avg Cycle Time</span>
              <span className="font-bold text-slate-200 font-mono">
                {velocity.avgCycleTimeDays || 0} days / task
              </span>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* WIDGET 3: Resource Workload & Capacity Heatmap */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Resource Allocation Heatmap
                  </h3>
                </div>
                {workload.overloadedCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => navigate('/tasks?status=in_progress')}
                    className="text-[11px] font-semibold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20 flex items-center gap-1 hover:bg-rose-500/20 transition cursor-pointer"
                    title="Inspect Overloaded Workload"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    {workload.overloadedCount} Overloaded
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                    Balanced Load
                  </span>
                )}
              </div>

              {/* Members High-Density Stack */}
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {workload.members?.length > 0 ? (
                  workload.members.slice(0, 5).map((m) => (
                    <div
                      key={m.assigneeId}
                      onClick={() => navigate(`/tasks?assigneeId=${m.assigneeId}`)}
                      className="flex items-center justify-between p-2 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] hover:border-emerald-500/40 hover:bg-emerald-500/5 transition cursor-pointer"
                      title={`Filter tasks assigned to ${m.name}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {m.avatar ? (
                          <img
                            src={m.avatar}
                            alt={m.name}
                            className="w-6 h-6 rounded-full object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-[#1E2235] text-[10px] font-bold text-slate-300 flex items-center justify-center shrink-0">
                            {m.name.charAt(0)}
                          </div>
                        )}
                        <div className="truncate">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {m.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {m.employeeCode || 'EMP'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold font-mono px-2 py-0.5 rounded-md ${
                            m.isOverloaded
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : m.isUnderAllocated
                              ? 'bg-slate-500/20 text-slate-400'
                              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          }`}
                        >
                          {m.activeTasksCount} tasks
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-slate-500 text-center py-6">
                    No active task assignments found
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] flex items-center justify-between text-xs text-slate-400">
              <span>Active Assignees: <strong className="text-slate-200 font-mono">{workload.totalActiveAssignees || 0}</strong></span>
              <span><strong className="text-emerald-400 font-mono">{workload.balancedCount || 0}</strong> optimal capacity</span>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* WIDGET 4: Milestone Achievement Rate */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Flag className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Milestone Achievement Pacing
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 rounded-md border border-emerald-500/20 transition cursor-pointer flex items-center gap-1 font-mono"
                >
                  <span>{milestones.pacingScore || 100}% on pace</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Milestone Status Distribution */}
              <div className="grid grid-cols-4 gap-2 mb-4 text-center">
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926]">
                  <div className="text-[10px] text-slate-400">Pending</div>
                  <div className="text-xs font-bold font-mono text-slate-300">
                    {milestones.statusDistribution?.pending || 0}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926]">
                  <div className="text-[10px] text-slate-400">In Prog</div>
                  <div className="text-xs font-bold font-mono text-amber-400">
                    {milestones.statusDistribution?.in_progress || 0}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926]">
                  <div className="text-[10px] text-slate-400">Achieved</div>
                  <div className="text-xs font-bold font-mono text-emerald-400">
                    {milestones.statusDistribution?.achieved || 0}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926]">
                  <div className="text-[10px] text-slate-400">Missed</div>
                  <div className="text-xs font-bold font-mono text-rose-400">
                    {milestones.statusDistribution?.missed || 0}
                  </div>
                </div>
              </div>

              {/* Upcoming Milestones List */}
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                  Due in Next 14 Days
                </div>
                {milestones.upcomingMilestones?.length > 0 ? (
                  milestones.upcomingMilestones.slice(0, 3).map((m) => (
                    <div
                      key={m._id}
                      onClick={() => navigate(`/projects/${m.projectId?._id || m.projectId}`)}
                      className="p-2 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] flex items-center justify-between text-xs hover:border-emerald-500/30 transition cursor-pointer"
                      title="Open Project Milestones"
                    >
                      <div className="truncate min-w-0 pr-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {m.name}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {m.projectId?.code ? `${m.projectId.code} · ` : ''}{m.code}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-medium text-amber-400 shrink-0">
                        {m.dueDate ? new Date(m.dueDate).toISOString().slice(0, 10) : ''}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-slate-500 py-3 text-center">
                    No critical milestones due within 14 days
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] text-xs text-slate-400 flex justify-between">
              <span>Total Tracked</span>
              <span className="font-bold text-slate-200 font-mono">
                {milestones.totalMilestones || 0} Milestones
              </span>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* WIDGET 5: Priority Risk Radar */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center">
                    <Flame className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Priority Risk Radar
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/tasks?priority=urgent,high')}
                  className="text-[11px] font-semibold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 px-2 py-0.5 rounded-md border border-rose-500/20 transition cursor-pointer flex items-center gap-1 font-mono"
                >
                  <span>{riskRadar.totalRiskTasks || 0} High/Urgent</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Deadline Proximity Matrix */}
              <div className="grid grid-cols-4 gap-2 mb-4 text-center">
                <button
                  type="button"
                  onClick={() => navigate('/tasks?priority=urgent,high&status=overdue')}
                  className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition cursor-pointer"
                  title="View Overdue Urgent Tasks"
                >
                  <div className="text-[9px] text-rose-300 font-bold uppercase">Overdue</div>
                  <div className="text-sm font-black text-rose-400 font-mono">
                    {riskRadar.overdueCount || 0}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/tasks?priority=urgent,high')}
                  className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/20 transition cursor-pointer"
                  title="View Critical Tasks (<24h)"
                >
                  <div className="text-[9px] text-amber-300 font-bold uppercase">&lt;24h</div>
                  <div className="text-sm font-black text-amber-400 font-mono">
                    {riskRadar.criticalCount || 0}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/tasks?priority=urgent,high')}
                  className="p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 hover:bg-yellow-500/20 transition cursor-pointer"
                  title="View Tasks Due in 24-48h"
                >
                  <div className="text-[9px] text-yellow-300 font-bold uppercase">24-48h</div>
                  <div className="text-sm font-black text-yellow-400 font-mono">
                    {riskRadar.highRiskCount || 0}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/tasks?priority=urgent,high')}
                  className="p-2 rounded-lg bg-slate-50 dark:bg-[#161926] hover:bg-slate-100 dark:hover:bg-[#1E2235] transition cursor-pointer"
                  title="View Tasks Due in 2-7d"
                >
                  <div className="text-[9px] text-slate-400 font-bold uppercase">2-7d</div>
                  <div className="text-sm font-black text-slate-300 font-mono">
                    {riskRadar.upcomingCount || 0}
                  </div>
                </button>
              </div>

              {/* Urgent Items List */}
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                  Imminent Deadlines
                </div>
                {riskRadar.topRiskItems?.length > 0 ? (
                  riskRadar.topRiskItems.slice(0, 3).map((t) => (
                    <div
                      key={t._id}
                      onClick={() => navigate('/tasks')}
                      className="p-2 rounded-xl border border-rose-500/20 bg-rose-500/5 hover:bg-rose-500/10 flex items-center justify-between text-xs transition cursor-pointer"
                      title="Inspect Risk Task in Task Manager"
                    >
                      <div className="truncate min-w-0 pr-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {t.title}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">{t.taskCode}</div>
                      </div>
                      <span className="text-[10px] font-bold font-mono text-rose-400 shrink-0">
                        {t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : 'Immediate'}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-slate-500 py-3 text-center">
                    No critical risk tasks requiring immediate action
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] text-xs text-slate-400 flex justify-between">
              <span>Risk Status</span>
              <span
                className={`font-semibold ${
                  riskRadar.overdueCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {riskRadar.overdueCount > 0 ? 'Requires Action' : 'All Clear'}
              </span>
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* WIDGET 6: Hours & Workload Estimation */}
          {/* --------------------------------------------------------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Clock className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Hours Burn & Estimation
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/timesheets/approvals')}
                  className="text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 rounded-md border border-emerald-500/20 transition cursor-pointer flex items-center gap-1 font-mono"
                  title="View Timesheet Approvals Queue"
                >
                  <span>{hours.utilizationRate || 0}% Utilized</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Hours Stat Cards */}
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div
                  onClick={() => navigate('/tasks')}
                  className="p-3.5 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer"
                  title="View Task Budgeted Hours"
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                    Estimated Hours
                  </div>
                  <div className="text-xl font-black text-slate-900 dark:text-white mt-1 font-mono">
                    {hours.totalEstimatedHours || 0}h
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Budgeted task scope</div>
                </div>

                <div
                  onClick={() => navigate('/timesheets/approvals')}
                  className="p-3.5 rounded-xl border border-slate-100 dark:border-[#161926] bg-slate-50/50 dark:bg-[#121420] hover:border-emerald-500/30 transition cursor-pointer"
                  title="View Approved Timesheets"
                >
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                    Logged Hours
                  </div>
                  <div className="text-xl font-black text-emerald-500 mt-1 font-mono">
                    {hours.totalLoggedHours || 0}h
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Approved timesheets</div>
                </div>
              </div>

              {/* Billable Split */}
              <div
                onClick={() => navigate('/reports/utilization')}
                className="space-y-2 text-xs hover:opacity-85 transition cursor-pointer"
                title="View Utilization Report"
              >
                <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                  <span>Billable: {hours.billableHours || 0}h</span>
                  <span>Non-Billable: {hours.nonBillableHours || 0}h</span>
                </div>
                <div className="h-2 w-full bg-slate-100 dark:bg-[#1E2235] rounded-full overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-500"
                    style={{
                      width: `${
                        hours.totalLoggedHours
                          ? ((hours.billableHours || 0) / hours.totalLoggedHours) * 100
                          : 0
                      }%`
                    }}
                    title={`Billable: ${hours.billableHours || 0}h`}
                  />
                  <div
                    className="h-full bg-slate-600 transition-all duration-500"
                    style={{
                      width: `${
                        hours.totalLoggedHours
                          ? ((hours.nonBillableHours || 0) / hours.totalLoggedHours) * 100
                          : 0
                      }%`
                    }}
                    title={`Non-Billable: ${hours.nonBillableHours || 0}h`}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#161926] text-xs text-slate-400 flex justify-between">
              <span>Variance Buffer</span>
              <span
                className={`font-bold font-mono ${
                  hours.varianceHours < 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {hours.varianceHours || 0}h remaining
              </span>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: DENSE KPI TABLE */}
      {activeView === 'table' && (
        <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E2235] flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Portfolio Charters High-Density Master Table
            </h3>
            <span className="text-xs text-slate-400 font-mono">{projects.length} Active Charters</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#161926] border-b border-slate-200 dark:border-[#1E2235] text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                <tr>
                  <th className="px-6 py-3">Code</th>
                  <th className="px-6 py-3">Project Charter</th>
                  <th className="px-6 py-3">Organization</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Progress</th>
                  <th className="px-6 py-3">Budget</th>
                  <th className="px-6 py-3">Schedule Bounds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#161926]">
                {projects.length > 0 ? (
                  projects.map((p) => (
                    <tr
                      key={p._id}
                      onClick={() => navigate(`/projects/${p._id}`)}
                      className="hover:bg-slate-50/50 dark:hover:bg-[#161926]/40 transition cursor-pointer"
                      title="Open Project Details"
                    >
                      <td className="px-6 py-3.5 font-mono font-bold text-emerald-500">
                        {p.code}
                      </td>
                      <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {p.name}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex flex-col gap-0.5">
                          {p.department && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                              Dept: {p.department}
                            </span>
                          )}
                          {p.team && (
                            <span className="text-[10px] text-emerald-500 dark:text-emerald-400 font-medium">
                              Team: {p.team}
                            </span>
                          )}
                          {!p.department && !p.team && (
                            <span className="text-[10px] text-slate-400 italic">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        <span className="px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                          {p.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-200 dark:bg-[#1E2235] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${p.progress || 0}%` }}
                            />
                          </div>
                          <span className="font-mono text-slate-400 text-[11px]">
                            {p.progress || 0}%
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                        {p.budgetPaisa > 0
                          ? `PKR ${(p.budgetPaisa / 100).toLocaleString()}`
                          : '—'}
                      </td>
                      <td className="px-6 py-3.5 text-slate-400 font-mono text-[11px]">
                        {p.startDate ? new Date(p.startDate).toISOString().slice(0, 10) : '—'} &rarr;{' '}
                        {p.endDate ? new Date(p.endDate).toISOString().slice(0, 10) : 'Ongoing'}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-400">
                      No projects found matching the selected scope.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Export Modal */}
      <ProjectExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />

      {/* Import Modal */}
      <ProjectImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
    </div>
  );
}
