/**
 * @file TeamCard.jsx
 * @description Team card for the Teams & Squads grid (DESIGN.md card primitive, UI-REFERENCE §5).
 *
 * Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 */

import React, { useState } from 'react';
import {
  Building2,
  Crown,
  MoreHorizontal,
  Edit,
  UserPlus,
  Archive,
  RotateCcw,
  ExternalLink,
  ChevronRight
} from 'lucide-react';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useNavigate } from 'react-router-dom';
import { useProjectAccess } from './projectParts.jsx';

const MENU_ITEM =
  'flex w-full items-center gap-2 px-3.5 py-2 text-start text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-[#13221B]';

export const TeamCard = ({ team, onEdit, onManageMembership, onArchive, onRestore }) => {
  const navigate = useNavigate();
  const [showMenu, setShowMenu] = useState(false);
  const { canManageTeams } = useProjectAccess();

  const isArchived = team.status === 'archived';
  const activeMembers = (team.members || []).filter((m) => m.status === 'active');
  const leader = team.leaderId;
  const projects = team.activeProjectsCount || 0;
  const openTeam = () => navigate(`/projects/teams/${team._id}`);
  const run = (fn) => () => {
    setShowMenu(false);
    fn(team);
  };

  return (
    <article
      className={`flex w-full flex-col rounded-xl border bg-white transition-colors dark:bg-[#111D17] ${
        isArchived
          ? 'border-[#EAECF0] opacity-75 dark:border-[#1A3125]'
          : 'border-[#EAECF0] hover:border-emerald-300 dark:border-[#1A3125] dark:hover:border-emerald-800'
      }`}
    >
      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* Code + status, menu */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-slate-600 dark:border-[#1A3125] dark:bg-[#13221B] dark:text-slate-300">
              {team.code}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                isArchived
                  ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400'
              }`}
            >
              {isArchived ? 'Archived' : 'Active'}
            </span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMenu((v) => !v)}
              aria-label={`Actions for ${team.name}`}
              aria-expanded={showMenu}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#13221B] dark:hover:text-white"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {showMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowMenu(false)} />
                <div className="absolute end-0 z-30 mt-1 w-44 rounded-xl border border-[#EAECF0] bg-white py-1.5 shadow-lg dark:border-[#1A3125] dark:bg-[#111D17]">
                  <button type="button" onClick={run(openTeam)} className={MENU_ITEM}>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    Team dashboard
                  </button>
                  {canManageTeams && (!isArchived ? (
                      <>
                        <button type="button" onClick={run(onEdit)} className={MENU_ITEM}>
                          <Edit className="h-3.5 w-3.5 text-slate-400" />
                          Edit charter
                        </button>
                        <button type="button" onClick={run(onManageMembership)} className={MENU_ITEM}>
                          <UserPlus className="h-3.5 w-3.5 text-slate-400" />
                          Roster & roles
                        </button>
                        <div className="my-1 border-t border-slate-100 dark:border-[#1A3125]" />
                        <button
                          type="button"
                          onClick={run(onArchive)}
                          className={`${MENU_ITEM} !text-amber-700 hover:!bg-amber-50 dark:!text-amber-400 dark:hover:!bg-amber-950/30`}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Archive team
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={run(onRestore)}
                        className={`${MENU_ITEM} !text-emerald-700 dark:!text-emerald-400`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore team
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Name, department, description */}
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">
            <button type="button" onClick={openTeam} className="hover:text-emerald-600 dark:hover:text-emerald-400">
              {team.name}
            </button>
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{team.departmentId?.name || 'No department'}</span>
          </p>
          <p
            className={`mt-3 line-clamp-2 min-h-[2.5rem] text-xs leading-5 ${
              team.description ? 'text-slate-600 dark:text-slate-400' : 'italic text-slate-400 dark:text-slate-500'
            }`}
          >
            {team.description || 'No charter description yet.'}
          </p>
        </div>

        {/* Leader */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-[#1A3125] dark:bg-[#13221B]">
          <div className="relative">
            <PersonAvatar name={leader?.name} src={leader?.avatar} size="md" />
            <span className="absolute -bottom-0.5 -end-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white ring-2 ring-slate-50 dark:ring-[#13221B]">
              <Crown className="h-2.5 w-2.5" aria-hidden="true" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Team leader</p>
            <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{leader?.name || 'Unassigned'}</p>
          </div>
          {leader?.employeeCode && (
            <span className="shrink-0 font-mono text-[11px] text-slate-400">{leader.employeeCode}</span>
          )}
        </div>

        {/* Members */}
        <div className="mt-auto flex items-center justify-between gap-3">
          {activeMembers.length === 0 ? (
            <span className="text-xs text-slate-400">No members yet</span>
          ) : (
            <div className="flex items-center -space-x-2">
              {activeMembers.slice(0, 5).map((m, idx) => (
                <span key={m.employeeId?._id || idx} title={`${m.employeeId?.name || 'Member'} · ${m.role || 'Member'}`}>
                  <PersonAvatar
                    name={m.employeeId?.name}
                    src={m.employeeId?.avatar}
                    size="sm"
                    className="ring-2 ring-white dark:ring-[#111D17]"
                  />
                </span>
              ))}
              {activeMembers.length > 5 && (
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 font-mono text-[11px] font-semibold text-slate-600 ring-2 ring-white dark:bg-[#13221B] dark:text-slate-300 dark:ring-[#111D17]">
                  +{activeMembers.length - 5}
                </span>
              )}
            </div>
          )}
          {isArchived && team.archivedAt && (
            <span className="text-[11px] text-slate-400">
              Archived {new Date(team.archivedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
          )}
        </div>
      </div>

      {/* Footer: counts + link */}
      <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 dark:border-[#1A3125]">
        <p className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-baseline gap-1">
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{activeMembers.length}</span>
            <span>{activeMembers.length === 1 ? 'member' : 'members'}</span>
          </span>
          <span className="flex items-baseline gap-1">
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">{projects}</span>
            <span>active {projects === 1 ? 'project' : 'projects'}</span>
            {team.assignedProjectsCount > projects && <span className="text-slate-400">of {team.assignedProjectsCount}</span>}
          </span>
        </p>
        <button
          type="button"
          onClick={openTeam}
          className="flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
        >
          Open team
          <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
};
