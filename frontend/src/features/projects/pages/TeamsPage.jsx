/**
 * @file TeamsPage.jsx
 * @description Master Teams & Squads Management Page with Dual View Switcher.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald
 */

import React, { useState } from 'react';
import {
  Users,
  Plus,
  Search,
  LayoutGrid,
  List,
  Crown,
  ExternalLink,
  Edit,
  UserPlus,
  Archive,
  RotateCcw
} from 'lucide-react';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { TeamCard } from '../components/TeamCard.jsx';
import { TeamModal } from '../components/TeamModal.jsx';
import { TeamMembershipModal } from '../components/TeamMembershipModal.jsx';
import { TeamArchiveModal } from '../components/TeamArchiveModal.jsx';
import { TeamRestoreModal } from '../components/TeamRestoreModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { useNavigate } from 'react-router-dom';
import { BackButton } from '../../../components/common/BackButton.jsx';

export const TeamsPage = () => {
  const navigate = useNavigate();

  // Active Tab: 'active' | 'archived'
  const [activeTab, setActiveTab] = useState('active');
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modal states
  const [isCharterModalOpen, setIsCharterModalOpen] = useState(false);
  const [isMembershipModalOpen, setIsMembershipModalOpen] = useState(false);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);

  // Queries
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const departments = deptRes?.data || [];

  const {
    data: teamsRes,
    isLoading,
    isFetching,
    refetch
  } = useGetTeamsQuery({
    status: activeTab,
    search: search.trim() || undefined,
    departmentId: departmentFilter || undefined,
    page,
    limit: 24
  });

  const teams = teamsRes?.data || [];
  const meta = teamsRes?.meta || { total: 0, totalPages: 1 };

  if (isLoading && !teamsRes) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <ScreenSkeleton variant="cards" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <BackButton fallback="/teams/my" />
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Teams & Squads
                </h1>
                <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                  {meta.total} {activeTab === 'active' ? 'Active' : 'Archived'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Organize staff into functional delivery teams with designated leaders and project charters
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />

          <Can I="team.manage" a="Team">
            <button
              type="button"
              onClick={() => {
                setSelectedTeam(null);
                setIsCharterModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Charter New Team</span>
            </button>
          </Can>
        </div>
      </div>

      {/* Tabs & Filter Bar */}
      <div className="p-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17] space-y-4">
        {/* Active vs Archived Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 w-fit">
            <button
              type="button"
              onClick={() => {
                setActiveTab('active');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'active'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              }`}
            >
              Active Teams
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('archived');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'archived'
                  ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
              }`}
            >
              Archived Teams
            </button>
          </div>

          {/* View Switcher: Cards vs Table */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
              title="Cards View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
              title="High-Density Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Department Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search teams by code, title, or mission..."
              className="w-full ps-9 pe-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
            />
          </div>

          <div>
            <select
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept._id} value={dept._id}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {teams.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17] space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {activeTab === 'active' ? 'No Active Teams Found' : 'No Archived Teams'}
          </h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {activeTab === 'active'
              ? 'Establish dedicated delivery squads with designated team leads and assigned departments.'
              : 'There are no archived teams in the historical ledger.'}
          </p>
          {activeTab === 'active' && (
            <Can I="team.manage" a="Team">
              <button
                type="button"
                onClick={() => {
                  setSelectedTeam(null);
                  setIsCharterModalOpen(true);
                }}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/60 transition-all cursor-pointer"
              >
                Charter First Team
              </button>
            </Can>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        /* Cards Grid View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {teams.map((team) => (
            <TeamCard
              key={team._id}
              team={team}
              onEdit={(t) => {
                setSelectedTeam(t);
                setIsCharterModalOpen(true);
              }}
              onManageMembership={(t) => {
                setSelectedTeam(t);
                setIsMembershipModalOpen(true);
              }}
              onArchive={(t) => {
                setSelectedTeam(t);
                setIsArchiveModalOpen(true);
              }}
              onRestore={(t) => {
                setSelectedTeam(t);
                setIsRestoreModalOpen(true);
              }}
            />
          ))}
        </div>
      ) : (
        /* High-Density Table View */
        <div className="rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Team Name</th>
                  <th className="px-5 py-3.5">Department</th>
                  <th className="px-5 py-3.5">Team Leader</th>
                  <th className="px-5 py-3.5 text-center">Members</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {teams.map((team) => {
                  const activeMembersCount = (team.members || []).filter((m) => m.status === 'active').length;
                  return (
                    <tr
                      key={team._id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-850/50 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                        {team.code}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-slate-900 dark:text-white">
                        <button
                          type="button"
                          onClick={() => navigate(`/projects/teams/${team._id}`)}
                          className="hover:text-emerald-500 hover:underline cursor-pointer text-left"
                        >
                          {team.name}
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 dark:text-slate-400">
                        {team.departmentId?.name || 'Department'}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {team.leaderId?.name || 'Unassigned'}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-center font-semibold text-slate-700 dark:text-slate-300">
                        {activeMembersCount}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            team.status === 'archived'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40'
                          }`}
                        >
                          {team.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/projects/teams/${team._id}`)}
                            title="Open Dashboard"
                            className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          <Can I="team.manage" a="Team">
                            {team.status === 'active' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTeam(team);
                                    setIsCharterModalOpen(true);
                                  }}
                                  title="Edit Charter"
                                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTeam(team);
                                    setIsMembershipModalOpen(true);
                                  }}
                                  title="Roster & Roles"
                                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                                >
                                  <UserPlus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTeam(team);
                                    setIsArchiveModalOpen(true);
                                  }}
                                  title="Archive Team"
                                  className="p-1.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 rounded-lg cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTeam(team);
                                  setIsRestoreModalOpen(true);
                                }}
                                title="Restore Team"
                                className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </Can>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination Controls */}
      {meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2">
          <span>
            Showing Page {meta.page} of {meta.totalPages} ({meta.total} teams)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Modal Dialogs */}
      {isCharterModalOpen && (
        <TeamModal
          isOpen={isCharterModalOpen}
          onClose={() => setIsCharterModalOpen(false)}
          team={selectedTeam}
        />
      )}

      {isMembershipModalOpen && selectedTeam && (
        <TeamMembershipModal
          isOpen={isMembershipModalOpen}
          onClose={() => setIsMembershipModalOpen(false)}
          teamId={selectedTeam._id}
        />
      )}

      {isArchiveModalOpen && selectedTeam && (
        <TeamArchiveModal
          isOpen={isArchiveModalOpen}
          onClose={() => setIsArchiveModalOpen(false)}
          team={selectedTeam}
        />
      )}

      {isRestoreModalOpen && selectedTeam && (
        <TeamRestoreModal
          isOpen={isRestoreModalOpen}
          onClose={() => setIsRestoreModalOpen(false)}
          team={selectedTeam}
        />
      )}
    </div>
  );
};
