/**
 * @file MyTeamPage.jsx
 * @description Enterprise "My Team" Portal for Module M22 & M4.
 * 
 * SPECIFICATION & CAPABILITIES (Plan 42-24):
 * - Unified My Team portal for both Functional Delivery Squads (M22) & Administrative Direct Reports (M4).
 * - Automatic visibility for logged-in employee: member, team leader (👑), manager.
 * - Multi-team membership support with interactive squad switcher cards.
 * - 7 Deep-dive tabs for selected squad:
 *   1. Squad Roster (search, role filters, member cards, leadership spotlight)
 *   2. Assigned Projects (direct project attribution, progress bars, deadlines)
 *   3. My Tasks (personal tasks under this squad with due date warnings)
 *   4. Team Tasks (PBAC-scoped team tasks strictly rendered for authorized leaders/managers)
 *   5. Team Attachments (scoped AttachmentList for charters and specifications)
 *   6. Membership & History (personal join date, role transitions, audit trail)
 *   7. Direct Reports (dynamically rendered for line managers with shift roster breakdown)
 * - Strict RBAC/PBAC compliance: zero DOM footprint for unauthorized controls.
 * - Elvara Emerald (#00C471) design system adhering to DESIGN.md.
 */

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Sun,
  Moon,
  Search,
  Building2,
  Briefcase,
  UserCheck,
  ShieldCheck,
  Filter,
  RefreshCw,
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FolderOpen,
  Calendar,
  History,
  Paperclip,
  ExternalLink,
  ChevronRight,
  Layers,
  ArrowUpRight
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../hooks/useAuth.js';
import { Can } from '../../../components/common/Can.jsx';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { StatCard } from '../../../components/common/StatCard.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { TeamMemberCard } from '../components/TeamMemberCard.jsx';
import { MyTeamCard } from '../components/MyTeamCard.jsx';
import AttachmentList from '../../projects/components/AttachmentList.jsx';
import ActivityTimeline from '../../projects/components/ActivityTimeline.jsx';
import {
  useGetMyTeamOverviewQuery,
  useGetMyTeamTasksQuery
} from '../../projects/teamsApi.js';

export const MyTeamPage = () => {
  const navigate = useNavigate();
  const { user, isSuperAdmin } = useAuth();

  // Unified Overview Query (Squads + Projects + Personal Tasks + Direct Reports)
  const { data: res, isLoading, isFetching, refetch } = useGetMyTeamOverviewQuery();
  const overviewData = res?.data || {
    employee: null,
    squads: [],
    directReports: [],
    isLineManager: false,
    stats: {}
  };

  const { squads = [], directReports = [], isLineManager = false } = overviewData;

  // Selected squad state (defaults to first assigned squad)
  const [selectedSquadId, setSelectedSquadId] = useState(null);
  const activeSquad = useMemo(() => {
    if (selectedSquadId) {
      return squads.find((s) => s._id === selectedSquadId) || squads[0] || null;
    }
    return squads[0] || null;
  }, [squads, selectedSquadId]);

  // Tab State
  const defaultTab = squads.length > 0 ? 'roster' : (directReports.length > 0 ? 'direct_reports' : 'roster');
  const [activeTab, setActiveTab] = useState(defaultTab);

  // Intra-Roster Search & Role Filter
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterRoleFilter, setRosterRoleFilter] = useState('ALL');

  // Direct Reports Search & Shift Filter
  const [directSearch, setDirectSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');

  // Query team tasks when team_tasks tab is active
  const canViewTeamTasks = Boolean(
    isSuperAdmin ||
    activeSquad?.isLeader ||
    user?.roles?.some((r) =>
      typeof r === 'object'
        ? r.name === 'Department Manager' || r.name === 'HR Manager'
        : r === 'Department Manager' || r === 'HR Manager'
    )
  );

  const { data: teamTasksRes, isFetching: isTasksFetching } = useGetMyTeamTasksQuery(
    activeSquad?._id,
    { skip: !activeSquad?._id || activeTab !== 'team_tasks' || !canViewTeamTasks }
  );
  const teamTasks = teamTasksRes?.data?.tasks || [];

  // Manual Refresh Handler
  const handleRefresh = async () => {
    try {
      const result = await refetch();
      if (result?.error) {
        toast.error('Failed to reload team data');
      } else {
        toast.success('My Team workspace reloaded');
      }
    } catch {
      toast.error('Network error while reloading');
    }
  };

  // Direct reports shift statistics
  const shiftStats = useMemo(() => {
    let dayCount = 0;
    let nightCount = 0;
    directReports.forEach((emp) => {
      if (emp.shift?.isCrossMidnight) nightCount++;
      else if (emp.shift) dayCount++;
    });
    return { dayCount, nightCount };
  }, [directReports]);

  // Filtered direct reports
  const filteredReports = useMemo(() => {
    return directReports.filter((member) => {
      if (shiftFilter === 'NIGHT' && !member.shift?.isCrossMidnight) return false;
      if (shiftFilter === 'DAY' && (member.shift?.isCrossMidnight || !member.shift)) return false;

      if (directSearch.trim()) {
        const term = directSearch.toLowerCase();
        const matchesName = member.name?.toLowerCase().includes(term);
        const matchesCode = member.employeeCode?.toLowerCase().includes(term);
        const matchesTitle = member.designation?.toLowerCase().includes(term);
        const matchesEmail = member.email?.toLowerCase().includes(term);
        return matchesName || matchesCode || matchesTitle || matchesEmail;
      }
      return true;
    });
  }, [directReports, shiftFilter, directSearch]);

  // Filtered Squad Roster
  const filteredRoster = useMemo(() => {
    if (!activeSquad?.members) return [];
    return activeSquad.members.filter((m) => {
      if (m.status !== 'active') return false;
      if (rosterRoleFilter !== 'ALL' && m.role !== rosterRoleFilter) return false;

      if (rosterSearch.trim()) {
        const term = rosterSearch.toLowerCase();
        const emp = m.employeeId || {};
        const matchesName = emp.name?.toLowerCase().includes(term);
        const matchesCode = emp.employeeCode?.toLowerCase().includes(term);
        const matchesEmail = emp.email?.toLowerCase().includes(term);
        return matchesName || matchesCode || matchesEmail;
      }
      return true;
    });
  }, [activeSquad, rosterRoleFilter, rosterSearch]);

  if (isLoading) {
    return <ScreenSkeleton />;
  }

  const hasSquads = squads.length > 0;
  const hasReports = directReports.length > 0;

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Page Header with Refresh */}
      <PageHeader
        title="My Team"
        subtitle={
          hasSquads
            ? `Your functional delivery squads (${squads.length}), assigned projects, and team workspace.`
            : 'Manage and view your direct reports and shift rosters.'
        }
        actions={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isFetching}
              title="Reload team data"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#15241C] shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-emerald-500' : 'text-slate-400'}`} />
              <span>{isFetching ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            {/* Quick Link to Project Teams Console if user has team.view */}
            <Can I="team.view" a="Team">
              <button
                type="button"
                onClick={() => navigate('/projects/teams')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer"
              >
                <span>All Company Squads</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </Can>
          </div>
        }
      />

      {/* 2. Global Empty State: No squads and no direct reports */}
      {!hasSquads && !hasReports && (
        <div className="p-8 rounded-3xl border border-dashed border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] text-center max-w-xl mx-auto space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            No Active Team or Squad Assignments
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            You are not currently assigned to any delivery squads or direct reporting teams.
            Contact your department manager or team lead to be chartered into a functional squad.
          </p>
        </div>
      )}

      {/* 3. Multi-Squad Selector Grid (When employee belongs to >1 squad) */}
      {squads.length > 1 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              My Assigned Squads ({squads.length})
            </h2>
            <span className="text-[11px] text-slate-400">Select a squad to inspect workspace</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {squads.map((squad) => (
              <MyTeamCard
                key={squad._id}
                squad={squad}
                isSelected={activeSquad?._id === squad._id}
                onSelect={(id) => setSelectedSquadId(id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* 4. Active Squad Workspace Hero & Tabs (If employee belongs to at least 1 squad) */}
      {activeSquad && (
        <div className="space-y-5">
          {/* Active Squad Hero Banner */}
          <div className="rounded-3xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              {/* Left Identity */}
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                  <Users className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center flex-wrap gap-2 mb-1">
                    <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                      {activeSquad.code}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5" />
                      {activeSquad.departmentId?.name || 'Department'}
                    </span>
                    {activeSquad.isLeader ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
                        <Crown className="w-3 h-3" />
                        <span>SQUAD LEADER</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
                        {activeSquad.myRole || 'Member'}
                      </span>
                    )}
                  </div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    {activeSquad.name}
                  </h1>
                </div>
              </div>

              {/* Right Leader Spotlight & Navigation */}
              <div className="flex items-center gap-4 self-end md:self-auto">
                {activeSquad.leaderId && (
                  <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-slate-50 dark:bg-[#121420] border border-slate-200/80 dark:border-[#1E2235]">
                    {activeSquad.leaderId.avatar ? (
                      <img
                        src={activeSquad.leaderId.avatar}
                        alt={activeSquad.leaderId.name}
                        className="w-8 h-8 rounded-full object-cover border border-amber-500/30 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-500/10 text-amber-500 font-bold flex items-center justify-center text-xs border border-amber-500/20 shrink-0">
                        {activeSquad.leaderId.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="text-left text-xs">
                      <div className="text-[9px] uppercase font-black text-slate-400">Team Leader</div>
                      <div className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                        {activeSquad.leaderId.name}
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => navigate(`/projects/teams/${activeSquad._id}`)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  <span>Team Dashboard</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quick KPI Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-[#1E2235]">
              <div className="p-2.5 rounded-xl bg-slate-50/60 dark:bg-[#121420]/60 border border-slate-100 dark:border-[#1E2235]/60 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Teammates</div>
                <div className="text-base font-black text-slate-900 dark:text-white font-mono mt-0.5">
                  {activeSquad.stats?.totalMembers || activeSquad.members?.length || 0}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/60 dark:bg-[#121420]/60 border border-slate-100 dark:border-[#1E2235]/60 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Assigned Projects</div>
                <div className="text-base font-black text-blue-500 font-mono mt-0.5">
                  {activeSquad.stats?.totalProjects || 0}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/60 dark:bg-[#121420]/60 border border-slate-100 dark:border-[#1E2235]/60 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Active Execution</div>
                <div className="text-base font-black text-emerald-500 font-mono mt-0.5">
                  {activeSquad.stats?.activeProjects || 0}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50/60 dark:bg-[#121420]/60 border border-slate-100 dark:border-[#1E2235]/60 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">My Pending Tasks</div>
                <div className="text-base font-black text-amber-500 font-mono mt-0.5">
                  {activeSquad.stats?.myPendingTasks || 0}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Deep-Dive Tabs Bar */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#11131E] rounded-2xl border border-slate-200 dark:border-[#1E2235] overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'roster'
                  ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Squad Roster ({activeSquad.stats?.totalMembers || activeSquad.members?.length || 0})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('projects')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'projects'
                  ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Assigned Projects ({activeSquad.stats?.totalProjects || 0})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('my_tasks')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'my_tasks'
                  ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              My Tasks ({activeSquad.myTasks?.length || 0})
            </button>

            {/* PBAC-Guarded Team Tasks Tab */}
            {canViewTeamTasks && (
              <button
                type="button"
                onClick={() => setActiveTab('team_tasks')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'team_tasks'
                    ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Team Tasks
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('attachments')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'attachments'
                  ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Team Attachments
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Membership History
            </button>

            {/* Dynamic Direct Reports Tab (Only for Line Managers) */}
            {hasReports && (
              <button
                type="button"
                onClick={() => setActiveTab('direct_reports')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'direct_reports'
                    ? 'bg-white dark:bg-[#1E2235] text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Direct Reports ({directReports.length})</span>
              </button>
            )}
          </div>

          {/* TAB 1: SQUAD ROSTER */}
          {activeTab === 'roster' && (
            <div className="space-y-4">
              {/* Roster Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Search teammate by name, code..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {['ALL', 'Lead', 'Senior', 'Specialist', 'Member'].map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setRosterRoleFilter(role)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                        rosterRoleFilter === role
                          ? 'bg-emerald-500 text-white shadow-2xs'
                          : 'bg-slate-100 dark:bg-[#121420] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>

              {/* Roster Member Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredRoster.map((member) => {
                  const emp = member.employeeId || {};
                  const isSquadLeader = activeSquad.leaderId?._id?.toString() === emp._id?.toString();

                  return (
                    <div
                      key={emp._id || Math.random()}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] flex items-start gap-3.5 shadow-2xs hover:border-emerald-500/30 transition"
                    >
                      {emp.avatar ? (
                        <img
                          src={emp.avatar}
                          alt={emp.name}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold flex items-center justify-center text-sm border border-emerald-500/20 shrink-0">
                          {emp.name ? emp.name.slice(0, 2).toUpperCase() : 'TM'}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {emp.name}
                          </h4>
                          {isSquadLeader ? (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-sm bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-0.5 shrink-0">
                              <Crown className="w-2.5 h-2.5" />
                              <span>LEADER</span>
                            </span>
                          ) : (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-sm bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                              {member.role || 'Member'}
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {emp.employeeCode || 'EMP-XXXX'}
                        </div>

                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {emp.email}
                        </div>

                        <div className="text-[10px] text-slate-400 mt-2 pt-2 border-t border-slate-100 dark:border-[#161926] flex items-center justify-between">
                          <span>Joined {new Date(member.joinedAt || Date.now()).toLocaleDateString()}</span>
                          <span className="text-emerald-500 font-semibold">Active Member</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: ASSIGNED PROJECTS */}
          {activeTab === 'projects' && (
            <div className="space-y-4">
              {(!activeSquad.assignedProjects || activeSquad.assignedProjects.length === 0) ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-[#1E2235] text-center text-xs text-slate-400">
                  No projects are currently assigned to this delivery squad.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeSquad.assignedProjects.map((project) => (
                    <div
                      key={project._id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] flex flex-col justify-between space-y-3 shadow-2xs hover:border-emerald-500/30 transition"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800/60">
                            {project.code}
                          </span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                            {project.status?.replace('_', ' ')}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {project.name}
                        </h4>

                        {project.managerId && (
                          <div className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
                            <span className="font-semibold text-slate-500">PM:</span>
                            <span>{project.managerId.name}</span>
                          </div>
                        )}
                      </div>

                      {/* Progress Bar */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1 text-slate-400">
                          <span>Delivery Progress</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {project.progress || 0}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                            style={{ width: `${project.progress || 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-[#1E2235] flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          Target: {project.targetDate ? new Date(project.targetDate).toLocaleDateString() : 'TBD'}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate('/projects/portfolio')}
                          className="font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 flex items-center gap-1 cursor-pointer"
                        >
                          <span>Portfolio View</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MY TASKS */}
          {activeTab === 'my_tasks' && (
            <div className="space-y-4">
              {(!activeSquad.myTasks || activeSquad.myTasks.length === 0) ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-[#1E2235] text-center text-xs text-slate-400">
                  You have no pending tasks assigned under this squad's projects.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeSquad.myTasks.map((task) => {
                    const isOverdue =
                      task.dueDate &&
                      new Date(task.dueDate) < new Date() &&
                      task.status !== 'completed';

                    return (
                      <div
                        key={task._id}
                        className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-emerald-500/30 transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {task.taskCode}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              {task.projectId?.name || 'Project'}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {task.title}
                          </h4>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 self-end sm:self-center text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold text-[10px] uppercase ${
                              task.priority === 'urgent'
                                ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                : task.priority === 'high'
                                ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {task.priority || 'Normal'}
                          </span>

                          <span className="text-[11px] font-mono text-slate-500">
                            Due: {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'None'}
                          </span>

                          {isOverdue && (
                            <span className="text-[10px] font-extrabold text-rose-500 flex items-center gap-0.5">
                              <AlertTriangle className="w-3 h-3" />
                              Overdue
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => navigate('/projects/tasks')}
                            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-500 transition cursor-pointer"
                            title="Open Tasks Console"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TEAM TASKS (PBAC Scoped) */}
          {activeTab === 'team_tasks' && canViewTeamTasks && (
            <div className="space-y-4">
              {isTasksFetching ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading squad tasks...</div>
              ) : teamTasks.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-[#1E2235] text-center text-xs text-slate-400">
                  No active tasks found across this team's delivery projects.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {teamTasks.map((task) => (
                    <div
                      key={task._id}
                      className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-emerald-500/30 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-sm bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {task.taskCode}
                          </span>
                          <span className="text-[11px] text-slate-400 truncate">
                            {task.projectId?.name}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {task.title}
                        </h4>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-end sm:self-center text-xs">
                        {task.assigneeId && (
                          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            {task.assigneeId.avatar ? (
                              <img
                                src={task.assigneeId.avatar}
                                alt={task.assigneeId.name}
                                className="w-5 h-5 rounded-full object-cover"
                              />
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-500 text-[9px] font-bold flex items-center justify-center">
                                {task.assigneeId.name.slice(0, 1)}
                              </div>
                            )}
                            <span className="text-[11px] font-medium">{task.assigneeId.name}</span>
                          </div>
                        )}

                        <span className="px-2 py-0.5 rounded-md font-bold text-[10px] uppercase bg-slate-100 dark:bg-slate-800 text-slate-500">
                          {task.status?.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: TEAM ATTACHMENTS */}
          {activeTab === 'attachments' && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <Paperclip className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Team Charters, Specs & Files
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Scoped document repository for {activeSquad.name}
                    </p>
                  </div>
                </div>
              </div>

              <AttachmentList entityType="team" entityId={activeSquad._id} />
            </div>
          )}

          {/* TAB 6: MEMBERSHIP & HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              {/* My Personal Membership Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] shadow-xs">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  My Squad Membership Profile
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#121420]">
                    <span className="text-[10px] text-slate-400 block">Current Assignment</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {activeSquad.isLeader ? '👑 Squad Leader' : (activeSquad.myRole || 'Member')}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#121420]">
                    <span className="text-[10px] text-slate-400 block">Department Alignment</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {activeSquad.departmentId?.name || 'Department'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#121420]">
                    <span className="text-[10px] text-slate-400 block">Status</span>
                    <span className="font-bold text-emerald-500">Active Status</span>
                  </div>
                </div>
              </div>

              {/* Squad Audit Trail */}
              <div className="rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                    <History className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Squad Lifecycle & Activity Trail
                  </h3>
                </div>
                <ActivityTimeline entityType="team" entityId={activeSquad._id} />
              </div>
            </div>
          )}

          {/* TAB 7: DIRECT REPORTS (DYNAMIC) */}
          {activeTab === 'direct_reports' && hasReports && (
            <div className="space-y-5">
              {/* Stat Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <StatCard
                  title="Direct Reports"
                  value={directReports.length}
                  icon={Users}
                  description="Subordinates reporting directly to you"
                />
                <StatCard
                  title="Day Shift Members"
                  value={shiftStats.dayCount}
                  icon={Sun}
                  description="Assigned standard operational daytime hours"
                />
                <StatCard
                  title="Night Shift Members"
                  value={shiftStats.nightCount}
                  icon={Moon}
                  description="Assigned cross-midnight overnight rosters"
                />
              </div>

              {/* Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={directSearch}
                    onChange={(e) => setDirectSearch(e.target.value)}
                    placeholder="Search direct report by name, code, title..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShiftFilter('ALL')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                      shiftFilter === 'ALL'
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-[#121420] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    All Shifts ({directReports.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShiftFilter('DAY')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition flex items-center gap-1 ${
                      shiftFilter === 'DAY'
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-[#121420] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>Day ({shiftStats.dayCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShiftFilter('NIGHT')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition flex items-center gap-1 ${
                      shiftFilter === 'NIGHT'
                        ? 'bg-emerald-500 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-[#121420] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>Night ({shiftStats.nightCount})</span>
                  </button>
                </div>
              </div>

              {/* Direct Reports Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredReports.map((member) => (
                  <TeamMemberCard key={member._id} member={member} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. Direct Reports Fallback View (When user has NO squads, but has direct reports) */}
      {!hasSquads && hasReports && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard
              title="Direct Reports"
              value={directReports.length}
              icon={Users}
              description="Subordinates reporting directly to you"
            />
            <StatCard
              title="Day Shift Members"
              value={shiftStats.dayCount}
              icon={Sun}
              description="Assigned standard operational daytime hours"
            />
            <StatCard
              title="Night Shift Members"
              value={shiftStats.nightCount}
              icon={Moon}
              description="Assigned cross-midnight overnight rosters"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredReports.map((member) => (
              <TeamMemberCard key={member._id} member={member} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default MyTeamPage;
