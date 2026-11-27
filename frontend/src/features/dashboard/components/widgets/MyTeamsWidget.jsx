/**
 * @file MyTeamsWidget.jsx
 * @description Executive & Self-Service Widget displaying user's assigned delivery squads.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Crown,
  Briefcase,
  ChevronRight,
  Building2,
  ExternalLink
} from 'lucide-react';
import { useGetMyTeamsQuery } from '../../../projects/teamsApi.js';

export const MyTeamsWidget = ({ title = 'My Squads & Delivery Teams' }) => {
  const navigate = useNavigate();
  const { data: res, isLoading } = useGetMyTeamsQuery();

  const data = res?.data || { allTeams: [] };
  const { allTeams } = data;

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm animate-pulse space-y-3">
        <div className="h-4 w-32 bg-slate-200 dark:bg-slate-800 rounded-lg" />
        <div className="h-20 bg-slate-100 dark:bg-slate-950/60 rounded-2xl" />
      </div>
    );
  }

  if (allTeams.length === 0) {
    return (
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
          </div>
        </div>
        <div className="p-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
          No functional squad assignments found for your employee profile.
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
            <span className="text-[10px] text-slate-400">
              {allTeams.length} Active {allTeams.length === 1 ? 'Assignment' : 'Assignments'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/projects/teams')}
          className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 flex items-center gap-1 cursor-pointer transition-colors"
        >
          <span>All Teams</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Grid of Teams */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {allTeams.map((team) => (
          <div
            key={team._id}
            onClick={() => navigate(`/projects/teams/${team._id}`)}
            className="group p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/40 hover:border-emerald-500/40 hover:bg-white dark:hover:bg-slate-900/60 transition-all cursor-pointer flex flex-col justify-between space-y-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                  {team.code}
                </span>

                {team.isLeader ? (
                  <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
                    <Crown className="w-2.5 h-2.5" />
                    <span>SQUAD LEADER</span>
                  </span>
                ) : (
                  <span className="text-[9px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {team.myRole}
                  </span>
                )}
              </div>

              <div className="mt-2">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors truncate">
                  {team.name}
                </h4>
                <div className="flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                  <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">{team.departmentId?.name || 'Department'}</span>
                </div>
              </div>
            </div>

            {/* Sub-footer stats */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3 font-medium">
                <span className="flex items-center gap-1">
                  <Users className="w-3 h-3 text-emerald-500" />
                  <span>{team.activeMembersCount || 0}</span>
                </span>
                <span className="flex items-center gap-1">
                  <Briefcase className="w-3 h-3 text-blue-500" />
                  <span>{team.activeProjectsCount || 0} active</span>
                </span>
              </div>
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                Open <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default MyTeamsWidget;
