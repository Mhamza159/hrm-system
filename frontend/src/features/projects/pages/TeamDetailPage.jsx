/**
 * @file TeamDetailPage.jsx
 * @description Deep Inspection & Functional Team Dashboard Console.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald
 */

import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Users,
  Building2,
  Crown,
  Briefcase,
  History,
  UserPlus,
  ShieldAlert,
  Search,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Activity,
  Trash2,
  UserCog,
  UserMinus,
  ChevronRight
} from 'lucide-react';
import { toast } from 'sonner';
import { useGetTeamDashboardQuery, useManageTeamMembershipMutation } from '../teamsApi.js';
import { TeamMembershipModal } from '../components/TeamMembershipModal.jsx';
import AttachmentList from '../components/AttachmentList.jsx';
import ActivityTimeline from '../components/ActivityTimeline.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';

const fieldCls =
  'h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500';

const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const HISTORY_STYLES = {
  added: { icon: UserPlus, verb: 'joined the squad', label: 'Added', dot: 'bg-emerald-500 text-white', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
  removed: { icon: UserMinus, verb: 'left the squad', label: 'Removed', dot: 'bg-rose-500 text-white', chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60' },
  role_changed: { icon: UserCog, verb: 'changed role', label: 'Role changed', dot: 'bg-amber-500 text-white', chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' }
};

export const TeamDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  // Active Tab: 'roster' | 'projects' | 'history' | 'attachments' | 'activity'
  const [activeTab, setActiveTab] = useState('roster');
  const [isMembershipModalOpen, setIsMembershipModalOpen] = useState(false);

  // Search & Filter state within tabs
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterRoleFilter, setRosterRoleFilter] = useState('all');
  const [historySearch, setHistorySearch] = useState('');

  // Role change inline modal state
  const [roleChangeMember, setRoleChangeMember] = useState(null);
  const [newSelectedRole, setNewSelectedRole] = useState('Member');
  const [roleChangeReason, setRoleChangeReason] = useState('');

  // Mutation
  const [manageMembership, { isLoading: isMutatingMembership }] = useManageTeamMembershipMutation();

  const { data: dashboardRes, isLoading, isFetching, refetch } = useGetTeamDashboardQuery(id);
  const data = dashboardRes?.data;
  const team = data?.team;
  const metrics = data?.metrics || {};
  const projects = data?.projects || [];
  const taskStats = metrics?.taskStats || { total: 0, todo: 0, inProgress: 0, inReview: 0, completed: 0, overdue: 0, completionRate: 0 };

  const leader = team?.leader;
  const members = team?.members || [];
  const history = team?.recentHistory || [];

  // Filtered Roster
  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      const emp = m.employeeId;
      if (rosterRoleFilter !== 'all' && m.role !== rosterRoleFilter) return false;
      if (rosterSearch.trim()) {
        const q = rosterSearch.toLowerCase();
        const name = (emp?.name || '').toLowerCase();
        const code = (emp?.employeeCode || emp?.employeeId || '').toLowerCase();
        const email = (emp?.email || '').toLowerCase();
        const desig = (emp?.designationId?.title || '').toLowerCase();
        return name.includes(q) || code.includes(q) || email.includes(q) || desig.includes(q);
      }
      return true;
    });
  }, [members, rosterSearch, rosterRoleFilter]);

  // Filtered History
  const filteredHistory = useMemo(() => {
    if (!historySearch.trim()) return history;
    const q = historySearch.toLowerCase();
    return history.filter((h) => {
      const empName = (h.employeeId?.name || '').toLowerCase();
      const empCode = (h.employeeId?.employeeCode || '').toLowerCase();
      const actor = (h.changedBy?.name || '').toLowerCase();
      const reason = (h.reason || '').toLowerCase();
      return empName.includes(q) || empCode.includes(q) || actor.includes(q) || reason.includes(q);
    });
  }, [history, historySearch]);

  // Handle Remove Member
  const handleRemoveMember = async (empId, empName) => {
    if (!window.confirm(`Are you sure you want to remove "${empName}" from this squad? Their task history will be preserved.`)) {
      return;
    }
    try {
      await manageMembership({
        id: team._id,
        action: 'remove',
        employeeId: empId,
        reason: 'Removed via Team Roster manager'
      }).unwrap();
      toast.success(`Removed "${empName}" from team roster`);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to remove team member');
    }
  };

  // Handle Submit Role Change
  const handleSubmitRoleChange = async (e) => {
    e.preventDefault();
    if (!roleChangeMember) return;
    try {
      await manageMembership({
        id: team._id,
        action: 'role_changed',
        employeeId: roleChangeMember.employeeId?._id || roleChangeMember.employeeId,
        role: newSelectedRole,
        reason: roleChangeReason.trim() || `Adjusted role to ${newSelectedRole}`
      }).unwrap();
      toast.success(`Updated role for "${roleChangeMember.employeeId?.name}" to ${newSelectedRole}`);
      setRoleChangeMember(null);
      setRoleChangeReason('');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to update member role');
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <ScreenSkeleton variant="dashboard" />
      </div>
    );
  }

  if (!team) {
    return (
      <div className="p-12 text-center rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <ShieldAlert className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Team Charter Not Found</h2>
        <p className="text-xs text-slate-400">The requested team may have been dissolved or archived.</p>
        <div className="flex justify-center"><BackButton fallback="/projects/teams" /></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <BackButton fallback="/projects/teams" />

      {/* Breadcrumb Navigation & Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div className="space-y-1.5">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span
              onClick={() => navigate('/projects/teams')}
              className="hover:text-emerald-500 transition-colors cursor-pointer"
            >
              Teams & Squads
            </span>
            <span>/</span>
            <span className="text-slate-700 dark:text-slate-300 font-semibold">{team.name}</span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {team.name}
            </h1>
            <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
              {team.code}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                team.status === 'archived'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40'
              }`}
            >
              {team.status === 'archived' ? 'Archived Squad' : 'Active Squad'}
            </span>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pl-1">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{team.department?.name || 'Department'} ({team.department?.code || ''})</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />

          <Can I="team.manage" a="Team">
            <button
              type="button"
              onClick={() => setIsMembershipModalOpen('roster')}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>Manage Roster</span>
            </button>
          </Can>
        </div>
      </div>

      {/* 5 KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* KPI 1: Team Leader Spotlight */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex items-center gap-3">
          <div className="relative shrink-0">
            {leader?.avatar ? (
              <img
                src={leader.avatar}
                alt={leader.name}
                className="w-10 h-10 rounded-xl object-cover border border-amber-500/30"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center font-bold text-xs">
                <Crown className="w-4 h-4" />
              </div>
            )}
            <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
              <Crown className="w-2.5 h-2.5" />
            </div>
          </div>
          <div className="min-w-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Team Leader
            </span>
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate block">
              {leader?.name || 'Unassigned'}
            </span>
            <span className="text-[10px] text-slate-400 font-mono truncate block">
              {leader?.employeeCode || leader?.email || ''}
            </span>
          </div>
        </div>

        {/* KPI 2: Active Members */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Active Members
            </span>
            <span className="text-xl font-extrabold text-slate-900 dark:text-white font-mono block">
              {metrics.totalMembers || 0}
            </span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
              Full Squad Capacity
            </span>
          </div>
        </div>

        {/* KPI 3: Assigned Projects */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20 flex items-center justify-center shrink-0">
            <Briefcase className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Assigned Projects
            </span>
            <span className="text-xl font-extrabold text-slate-900 dark:text-white font-mono block">
              {metrics.assignedProjectsCount || 0}
            </span>
            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">
              {metrics.activeProjectsCount || 0} In Active Execution
            </span>
          </div>
        </div>

        {/* KPI 4: Task Velocity Rollup */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 border border-purple-500/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Task Velocity
            </span>
            <span className="text-xl font-extrabold text-purple-600 dark:text-purple-400 font-mono block">
              {taskStats.completionRate}%
            </span>
            <span className="text-[10px] text-slate-400 truncate block">
              {taskStats.completed} of {taskStats.total} Resolved
            </span>
          </div>
        </div>

        {/* KPI 5: Overdue Tasks Alert */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
            taskStats.overdue > 0
              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
              : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
          }`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
              Overdue Risk
            </span>
            <span className={`text-xl font-extrabold font-mono block ${
              taskStats.overdue > 0 ? 'text-rose-500' : 'text-emerald-500'
            }`}>
              {taskStats.overdue}
            </span>
            <span className="text-[10px] text-slate-400 font-medium">
              {taskStats.overdue > 0 ? 'Past deadline' : 'Zero overdue tasks'}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('roster')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'roster'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Squad Roster ({members.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('projects')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'projects'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Assigned Projects ({projects.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'history'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Membership History</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('attachments')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'attachments'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Team Attachments</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeTab === 'activity'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Activity Trail</span>
        </button>
      </div>

      {/* Main Tab Panels Container */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        {/* ----------------------------------------------------------------- */}
        {/* TAB 1: SQUAD ROSTER */}
        {/* ----------------------------------------------------------------- */}
        {activeTab === 'roster' && (
          <div className="space-y-4">
            {/* Toolbar: Search & Role Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search by name, code or designation"
                  className={`${fieldCls} w-full pl-9 pr-3`}
                />
              </div>

              <div className="flex items-center gap-2">
                <select value={rosterRoleFilter} onChange={(e) => setRosterRoleFilter(e.target.value)} className={`${fieldCls} px-3`}>
                  <option value="all">All Squad Roles</option>
                  <option value="Lead">Lead</option>
                  <option value="Senior">Senior</option>
                  <option value="Specialist">Specialist</option>
                  <option value="Member">Member</option>
                </select>

                <Can I="team.manage" a="Team">
                  <button
                    type="button"
                    onClick={() => setIsMembershipModalOpen('add')}
                    className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Member</span>
                  </button>
                </Can>
              </div>
            </div>

            {/* Members Table */}
            {filteredMembers.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                No active squad members match the selected filter.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[880px] text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950/60 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Squad Role</th>
                      <th className="px-4 py-3">Designation</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Shift</th>
                      <th className="px-4 py-3">Joined</th>
                      <Can I="team.manage" a="Team">
                        <th className="px-4 py-3 text-right">Actions</th>
                      </Can>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredMembers.map((m) => {
                      const emp = m.employeeId || {};
                      const isLeader = (emp._id || emp) === (leader?._id || leader);
                      return (
                        <tr key={m._id || emp._id} className="align-middle hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {emp.avatar ? (
                                <img src={emp.avatar} alt={emp.name} className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 flex items-center justify-center font-bold text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                                  {emp.name?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'EM'}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-white truncate">{emp.name || 'Staff member'}</p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  <span className="font-mono">{emp.employeeCode || '—'}</span>
                                  {emp.email ? ` · ${emp.email}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {isLeader ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                <Crown className="w-3 h-3" /> Leader
                              </span>
                            ) : (
                              <span className="inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {m.role || 'Member'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{emp.designationId?.title || '—'}</td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{emp.departmentId?.name || '—'}</td>
                          <td className="px-4 py-3">
                            {emp.shiftId ? (
                              <div className="leading-tight">
                                <p className="text-slate-700 dark:text-slate-200 font-medium">{emp.shiftId.name}</p>
                                <p className="font-mono text-[10px] text-slate-400">{emp.shiftId.startTime}–{emp.shiftId.endTime}</p>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Not assigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(m.joinedAt)}</td>
                          <Can I="team.manage" a="Team">
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRoleChangeMember(m);
                                    setNewSelectedRole(m.role || 'Member');
                                    setRoleChangeReason('');
                                  }}
                                  title="Update squad role"
                                  className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition-colors"
                                >
                                  <UserCog className="w-4 h-4" />
                                </button>
                                {isLeader ? (
                                  // keeps the action column aligned on the leader row (leader cannot be removed)
                                  <span className="w-7" aria-hidden="true" />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveMember(emp._id || emp, emp.name || 'Member')}
                                    title="Remove from squad"
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </Can>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ----------------------------------------------------------------- */}
        {/* TAB 2: ASSIGNED PROJECTS */}
        {/* ----------------------------------------------------------------- */}
        {activeTab === 'projects' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/80">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Assigned Project Charters ({projects.length})
              </h3>
              <span className="text-xs text-slate-400">
                Direct portfolio linkages for team {team.code}
              </span>
            </div>

            {projects.length === 0 ? (
              <div className="p-12 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400 space-y-1">
                <Briefcase className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="font-semibold text-slate-600 dark:text-slate-300">No project charters assigned yet</p>
                <p>Assign this team to an active project via the Projects Portfolio module.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {projects.map((proj) => (
                  <div
                    key={proj._id}
                    onClick={() => navigate(`/projects/tasks?projectId=${proj._id}`)}
                    className="group p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 hover:border-emerald-500/40 hover:bg-white dark:hover:bg-slate-900 transition-all cursor-pointer flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 border border-blue-500/20">
                          {proj.code}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                          {proj.status}
                        </span>
                      </div>

                      <h4 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors mt-2 line-clamp-1">
                        {proj.name}
                      </h4>

                      {proj.managerId && (
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          <span>PM: {proj.managerId?.name || 'Assigned'}</span>
                        </div>
                      )}
                    </div>

                    {/* Progress Bar & Footer */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/60">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>Progress</span>
                        <span>{proj.progress || 0}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${proj.progress || 0}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
                        <span>{proj.startDate ? new Date(proj.startDate).toISOString().slice(0, 10) : '—'}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-0.5">
                          View Tasks <ChevronRight className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ----------------------------------------------------------------- */}
        {/* TAB 3: MEMBERSHIP AUDIT HISTORY */}
        {/* ----------------------------------------------------------------- */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Membership History</h3>
                <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                  {history.length}
                </span>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search by member, actor or reason"
                  className={`${fieldCls} w-full pl-9 pr-3`}
                />
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                No membership changes found.
              </div>
            ) : (
              <ol className="relative space-y-3 pl-9 before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
                {filteredHistory.map((h, i) => {
                  const style = HISTORY_STYLES[h.action] || HISTORY_STYLES.role_changed;
                  const Icon = style.icon;
                  const emp = h.employeeId || {};
                  return (
                    <li key={h._id || i} className="relative">
                      <span className={`absolute -left-9 top-3 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${style.dot}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {emp.avatar ? (
                            <img src={emp.avatar} alt={emp.name} className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {emp.name?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'EM'}
                            </div>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs text-slate-700 dark:text-slate-200">
                              <span className="font-semibold text-slate-900 dark:text-white">{emp.name || 'Staff member'}</span>{' '}
                              {style.verb}
                              {h.previousRole && h.newRole && (
                                <>
                                  {' '}<span className="text-slate-400 line-through">{h.previousRole}</span>
                                  <span className="mx-1 text-slate-400">→</span>
                                  <span className="font-semibold">{h.newRole}</span>
                                </>
                              )}
                              {!h.previousRole && h.newRole && h.action === 'added' && (
                                <> as <span className="font-semibold">{h.newRole}</span></>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              <span className="font-mono">{emp.employeeCode || ''}</span>
                              {emp.designationId?.title ? ` · ${emp.designationId.title}` : ''}
                            </p>
                            {h.reason && <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">“{h.reason}”</p>}
                          </div>
                        </div>
                        <div className="sm:text-right text-[11px] text-slate-400 shrink-0 space-y-0.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${style.chip}`}>{style.label}</span>
                          <p>{h.date ? new Date(h.date).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : ''}</p>
                          <p>by {h.changedBy?.name || h.changedBy?.email || 'System'}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}

        {/* ----------------------------------------------------------------- */}
        {/* TAB 4: TEAM ATTACHMENTS */}
        {/* ----------------------------------------------------------------- */}
        {activeTab === 'attachments' && (
          <div className="space-y-4">
            <AttachmentList
              entityType="team"
              entityId={team._id}
              title="Team Charters & Assets"
            />
          </div>
        )}

        {/* ----------------------------------------------------------------- */}
        {/* TAB 5: TEAM ACTIVITY TRAIL */}
        {/* ----------------------------------------------------------------- */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            <ActivityTimeline
              targetType="team"
              targetId={team._id}
              title="Team Activity & Audit Trail"
            />
          </div>
        )}
      </div>

      {/* Roster Add Member Modal */}
      {isMembershipModalOpen && (
        <TeamMembershipModal
          isOpen={Boolean(isMembershipModalOpen)}
          initialTab={isMembershipModalOpen === 'add' ? 'add' : 'roster'}
          onClose={() => setIsMembershipModalOpen(false)}
          teamId={team._id}
        />
      )}

      {/* Inline Role Change Dialog */}
      {roleChangeMember && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Update Squad Role
              </h3>
              <button
                type="button"
                onClick={() => setRoleChangeMember(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white text-xs cursor-pointer"
              >
                &times;
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Modifying responsibility for <strong>{roleChangeMember.employeeId?.name}</strong>.
            </p>

            <form onSubmit={handleSubmitRoleChange} className="space-y-3">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  New Squad Role
                </label>
                <select
                  value={newSelectedRole}
                  onChange={(e) => setNewSelectedRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="Member">Member</option>
                  <option value="Senior">Senior</option>
                  <option value="Specialist">Specialist</option>
                  <option value="Lead">Lead</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Reason / Justification
                </label>
                <input
                  type="text"
                  value={roleChangeReason}
                  onChange={(e) => setRoleChangeReason(e.target.value)}
                  placeholder="e.g. Promoted to Senior Technical Specialist"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRoleChangeMember(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMutatingMembership}
                  className="px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isMutatingMembership ? 'Saving...' : 'Update Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamDetailPage;
