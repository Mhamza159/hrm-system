/**
 * @file TeamDetailPage.jsx
 * @description Deep Inspection & Team Dashboard Console.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald
 */

import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Users,
  Building2,
  Crown,
  Briefcase,
  History,
  UserPlus,
  ShieldAlert,
  Calendar,
  Clock,
  Sparkles,
  ExternalLink
} from 'lucide-react';
import { useGetTeamDashboardQuery } from '../teamsApi.js';
import { TeamMembershipModal } from '../components/TeamMembershipModal.jsx';
import AttachmentList from '../components/AttachmentList.jsx';
import ActivityTimeline from '../components/ActivityTimeline.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';

export const TeamDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('roster'); // 'roster' | 'projects' | 'history'
  const [isMembershipModalOpen, setIsMembershipModalOpen] = useState(false);

  const { data: dashboardRes, isLoading, isFetching, refetch } = useGetTeamDashboardQuery(id);
  const data = dashboardRes?.data;
  const team = data?.team;
  const metrics = data?.metrics || {};
  const projects = data?.projects || [];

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
        <p className="text-xs text-slate-400">The requested team may have been dissolved or deleted.</p>
        <button
          type="button"
          onClick={() => navigate('/projects/teams')}
          className="px-4 py-2 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl"
        >
          Return to Teams
        </button>
      </div>
    );
  }

  const leader = team.leader;
  const members = team.members || [];
  const history = team.recentHistory || [];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Back button & Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/projects/teams')}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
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
                {team.status}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span>{team.department?.name || 'Department'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />

          <Can action="team.manage" subject="Team">
            <button
              type="button"
              onClick={() => setIsMembershipModalOpen(true)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>Manage Roster</span>
            </button>
          </Can>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Leader Spotlight */}
        <div className="p-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center font-bold text-lg shrink-0">
            <Crown className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Team Leader
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-white truncate block">
              {leader?.name || 'Unassigned'}
            </span>
            <span className="text-xs text-slate-400 truncate block">
              {leader?.email || leader?.employeeId || ''}
            </span>
          </div>
        </div>

        {/* Total Members */}
        <div className="p-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Active Members
            </span>
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white block">
              {metrics.totalMembers || 0}
            </span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
              Full Squad Capacity
            </span>
          </div>
        </div>

        {/* Assigned Projects */}
        <div className="p-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 flex items-center justify-center shrink-0">
            <Briefcase className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Assigned Projects
            </span>
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white block">
              {metrics.assignedProjectsCount || 0}
            </span>
            <span className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold">
              {metrics.activeProjectsCount || 0} In Active Execution
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('roster')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'roster'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          Squad Roster ({members.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('projects')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          Assigned Projects ({projects.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          Membership History
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('attachments')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'attachments'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          Team Attachments
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'activity'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
          }`}
        >
          Activity Trail
        </button>
      </div>

      {/* Tab Panels */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        {/* TAB 1: SQUAD ROSTER */}
        {activeTab === 'roster' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Team Members</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
              {members.map((m) => {
                const emp = m.employeeId;
                const isLeader = (emp?._id || emp) === (leader?._id || leader);
                return (
                  <div
                    key={m._id || emp?._id}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-850/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 flex items-center justify-center font-bold text-xs text-emerald-600 dark:text-emerald-400 shrink-0">
                        {emp?.name?.slice(0, 2).toUpperCase() || 'EM'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                            {emp?.name}
                          </span>
                          {isLeader && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 border border-amber-500/20">
                              LEADER
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 block truncate">
                          {emp?.designationId?.title || 'Team Member'} • {emp?.email}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs">
                      <span className="font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {m.role || 'Member'}
                      </span>
                      <span className="text-slate-400 text-[11px]">
                        Joined {m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : 'N/A'}
                      </span>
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
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Project Charters</h3>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">
                No active projects assigned to this team's members yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((proj) => (
                  <div
                    key={proj._id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 border border-blue-500/20">
                        {proj.code}
                      </span>
                      <span className="text-[10px] font-bold capitalize px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {proj.status}
                      </span>
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {proj.name}
                    </h4>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between">
                      <span>Billing: {proj.billingType}</span>
                      <span>{proj.members?.length || 0} members allocated</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MEMBERSHIP AUDIT HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Complete Roster Audit History</h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">No historical events recorded.</p>
            ) : (
              <div className="space-y-2.5">
                {history.map((h, i) => (
                  <div
                    key={h._id || i}
                    className="p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/30 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-md border ${
                            h.action === 'added'
                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                              : h.action === 'removed'
                              ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                              : 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                          }`}
                        >
                          {h.action}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {h.employeeId?.name || 'Staff Member'}
                        </span>
                      </div>
                      {h.reason && <p className="text-[11px] text-slate-400 italic">"{h.reason}"</p>}
                    </div>

                    <div className="text-right text-[10px] text-slate-400">
                      <div>{h.date ? new Date(h.date).toLocaleString() : ''}</div>
                      <div>By {h.changedBy?.name || 'Manager'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: TEAM ATTACHMENTS & ASSETS */}
        {activeTab === 'attachments' && (
          <div className="space-y-4">
            <AttachmentList
              entityType="Team"
              entityId={team._id}
              title="Team Charters & Assets"
            />
          </div>
        )}

        {/* TAB 5: TEAM ACTIVITY TRAIL */}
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

      {/* Roster Management Modal */}
      {isMembershipModalOpen && (
        <TeamMembershipModal
          isOpen={isMembershipModalOpen}
          onClose={() => setIsMembershipModalOpen(false)}
          teamId={team._id}
        />
      )}
    </div>
  );
};
