/**
 * @file TeamCard.jsx
 * @description High-Craft Elvara Emerald Card Representation for Teams.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald
 */

import React, { useState } from 'react';
import {
  Users,
  Building2,
  Crown,
  Briefcase,
  MoreVertical,
  Edit,
  UserPlus,
  Archive,
  RotateCcw,
  ExternalLink,
  ChevronRight
} from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';
import { useNavigate } from 'react-router-dom';

export const TeamCard = ({
  team,
  onEdit,
  onManageMembership,
  onArchive,
  onRestore
}) => {
  const navigate = useNavigate();
  const [showMenu, setShowMenu] = useState(false);

  const isArchived = team.status === 'archived';
  const activeMembers = (team.members || []).filter((m) => m.status === 'active');
  const leader = team.leaderId;

  return (
    <div
      className={`group relative rounded-3xl border transition-all duration-200 flex flex-col justify-between overflow-hidden ${
        isArchived
          ? 'bg-slate-50/50 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800/60 opacity-80'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 hover:shadow-xl hover:shadow-emerald-950/5 dark:hover:shadow-emerald-950/20'
      }`}
    >
      {/* Top Banner & Header */}
      <div className="p-5.5 space-y-4">
        {/* Status, Code & Menu */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-extrabold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 tracking-wider">
              {team.code}
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isArchived
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40'
              }`}
            >
              {isArchived ? 'Archived' : 'Active Squad'}
            </span>
          </div>

          {/* Action Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMenu(!showMenu)}
              className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMenu && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowMenu(false)}
                />
                <div className="absolute right-0 mt-1 w-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      navigate(`/projects/teams/${team._id}`);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    Team Dashboard
                  </button>

                  <Can I="team.manage" a="Team">
                    {!isArchived ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMenu(false);
                            onEdit(team);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center gap-2 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5 text-slate-400" />
                          Edit Charter
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMenu(false);
                            onManageMembership(team);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center gap-2 cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-slate-400" />
                          Roster & Roles
                        </button>
                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowMenu(false);
                            onArchive(team);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5 text-amber-500" />
                          Archive Team
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMenu(false);
                          onRestore(team);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-2 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-500" />
                        Restore Team
                      </button>
                    )}
                  </Can>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Team Title & Department */}
        <div>
          <h3
            onClick={() => navigate(`/projects/teams/${team._id}`)}
            className="text-base font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors cursor-pointer"
          >
            {team.name}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{team.departmentId?.name || 'Department'}</span>
          </div>
        </div>

        {/* Description */}
        {team.description ? (
          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
            {team.description}
          </p>
        ) : (
          <p className="text-xs text-slate-400 italic">No description charter provided.</p>
        )}

        {/* Leader Spotlight Banner */}
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              {leader?.avatar ? (
                <img
                  src={leader.avatar}
                  alt={leader.name}
                  className="w-8 h-8 rounded-xl object-cover border border-amber-500/30"
                />
              ) : (
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-xs border border-amber-500/20">
                  <Crown className="w-4 h-4" />
                </div>
              )}
              {leader?.avatar && (
                <div className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
                  <Crown className="w-2 h-2" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                Team Leader
              </span>
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate block">
                {leader?.name || 'Unassigned'}
              </span>
            </div>
          </div>
          <span className="text-[10px] text-slate-400 font-mono shrink-0">
            {leader?.employeeCode || leader?.employeeId || ''}
          </span>
        </div>

        {/* Member Avatars Stack */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center -space-x-2 overflow-hidden">
            {activeMembers.slice(0, 4).map((m, idx) => {
              const emp = m.employeeId;
              return (
                <div
                  key={emp?._id || idx}
                  className="inline-block h-7 w-7 rounded-full ring-2 ring-white dark:ring-slate-900 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-[10px] font-bold overflow-hidden"
                  title={`${emp?.name || 'Member'} (${m.role || 'Member'})`}
                >
                  {emp?.avatar ? (
                    <img src={emp.avatar} alt={emp?.name} className="h-full w-full object-cover" />
                  ) : (
                    <span>{emp?.name?.slice(0, 2).toUpperCase() || 'EM'}</span>
                  )}
                </div>
              );
            })}
            {activeMembers.length > 4 && (
              <span className="flex items-center justify-center h-7 w-7 rounded-full ring-2 ring-white dark:ring-slate-900 bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 font-mono">
                +{activeMembers.length - 4}
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400 font-medium">
            {activeMembers.length} {activeMembers.length === 1 ? 'member' : 'members'}
          </span>
        </div>

        {/* Archive Banner if archived */}
        {isArchived && (
          <div className="p-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-800/30 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between">
            <span>Archived Squad</span>
            {team.archivedAt && (
              <span className="font-mono text-[10px]">
                {new Date(team.archivedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Card Footer: Metrics & Navigation Link */}
      <div className="px-5.5 py-3.5 bg-slate-50/70 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-emerald-500" />
            <span>{activeMembers.length} Members</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-blue-500" />
            <span>{team.activeProjectsCount || 0} Projects</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate(`/projects/teams/${team._id}`)}
          className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 flex items-center gap-1 group/btn cursor-pointer"
        >
          <span>Dashboard</span>
          <ChevronRight className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </div>
  );
};
