/**
 * @file TeamsPage.jsx
 * @description Teams & squads: headline stats, search and department filter, active/archived tabs,
 * cards or a dense table. Create/edit/archive/restore/members only with useProjectAccess().canManageTeams.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { motion } from 'motion/react';
import { Users, Plus, Search, LayoutGrid, List, Crown, ExternalLink, Edit, UserPlus, Archive, RotateCcw, Briefcase, Gauge, Layers } from 'lucide-react';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { TeamCard } from '../components/TeamCard.jsx';
import { TeamModal } from '../components/TeamModal.jsx';
import { TeamMembershipModal } from '../components/TeamMembershipModal.jsx';
import { TeamArchiveModal } from '../components/TeamArchiveModal.jsx';
import { TeamRestoreModal } from '../components/TeamRestoreModal.jsx';
import { useProjectAccess, Chip } from '../components/projectParts.jsx';
import { Stat, Empty, Tabs } from '../../recruitment/components/recruitmentParts.jsx';
import { Avatar, btn, inputCls, cardCls, CountUp, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Select } from '../../../components/common/Select.jsx';

const iconBtn = 'rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#13221B] dark:hover:text-white cursor-pointer';
const activeOf = (team) => (team.members || []).filter((m) => m.status === 'active');

export const TeamsPage = () => {
  const navigate = useNavigate();
  // This is also a sidebar page; only show Back when opened from My Team ("All Company Squads")
  const fromMyTeam = Boolean(useLocation().state?.fromMyTeam);
  const access = useProjectAccess();
  const enter = useSafeMotion();

  const [status, setStatus] = useState('active');
  const [viewMode, setViewMode] = useState('cards');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // 'edit' | 'members' | 'archive' | 'restore'
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const departments = deptRes?.data || [];

  const { data: teamsRes, isLoading, isFetching, refetch } = useGetTeamsQuery({
    status,
    search: debounced || undefined,
    departmentId: departmentFilter || undefined,
    page,
    limit: 24
  });
  const teams = useMemo(() => teamsRes?.data || [], [teamsRes]);
  const meta = teamsRes?.meta || { total: 0, totalPages: 1, page: 1 };

  const stats = useMemo(() => {
    const people = new Set();
    let projects = 0;
    teams.forEach((t) => {
      activeOf(t).forEach((m) => people.add(String(m.employeeId?._id || m.employeeId)));
      projects += t.activeProjectsCount || 0;
    });
    return { people: people.size, projects, load: people.size ? projects / people.size : null };
  }, [teams]);

  const open = (kind, team = null) => {
    setSelected(team);
    setModal(kind);
  };
  const close = () => setModal(null);
  const partial = meta.total > teams.length;

  if (isLoading && !teamsRes) return <ScreenSkeleton variant="cards" />;

  const filtered = Boolean(debounced || departmentFilter);

  return (
    <motion.div {...enter} className="space-y-6">
      {fromMyTeam && <BackButton fallback="/teams/my" />}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Users className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Teams & squads
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Delivery teams with a leader and members from one department.
            {!access.teamsCompanyWide && access.canManageTeams && ' You can change teams in your own department.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {access.canManageTeams && (
            <button type="button" onClick={() => open('edit')} className={btn.primary}>
              <Plus className="h-4 w-4" /> New team
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Layers} tone="emerald" label={status === 'active' ? 'Active teams' : 'Archived teams'} value={<CountUp value={meta.total || 0} />} hint={filtered ? 'Matching your filters' : undefined} />
        <Stat icon={Users} tone="blue" label="People in teams" value={<CountUp value={stats.people} />} hint={partial ? `In the ${teams.length} teams shown` : 'Active members, counted once'} />
        <Stat icon={Briefcase} tone="slate" label="Active projects" value={<CountUp value={stats.projects} />} hint={partial ? `In the ${teams.length} teams shown` : 'Assigned to these teams'} />
        <Stat icon={Gauge} tone="amber" label="Load" value={stats.load == null ? '—' : stats.load.toFixed(1)} hint={stats.load == null ? 'No members yet' : 'Active projects per person'} />
      </div>

      <div className={`${cardCls} flex flex-col gap-3 p-3 lg:flex-row lg:items-center`}>
        <Tabs
          label="team-status"
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          tabs={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]}
        />
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by team name, code, leader or member"
            aria-label="Search teams"
            className={`${inputCls} pl-9`}
          />
        </div>
        <Select
          value={departmentFilter}
          onChange={(e) => { setDepartmentFilter(e.target.value); setPage(1); }}
          aria-label="Filter by department"
          className={`${inputCls} lg:!w-56`}
        >
          <option value="">All departments</option>
          {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
        </Select>
        <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Layout">
          {[['cards', LayoutGrid, 'Cards'], ['table', List, 'Table']].map(([v, Icon, l]) => (
            <button
              key={v}
              type="button"
              aria-pressed={viewMode === v}
              onClick={() => setViewMode(v)}
              title={l}
              className={`grid h-8 w-8 place-items-center rounded-md cursor-pointer ${viewMode === v ? 'bg-slate-100 text-slate-900 dark:bg-[#1A3125] dark:text-white' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      {teams.length === 0 ? (
        <Empty
          icon={Users}
          title={filtered ? 'No team matches your filters' : status === 'active' ? 'No teams yet' : 'No archived teams'}
          action={
            filtered ? (
              <button type="button" className={btn.quiet} onClick={() => { setSearch(''); setDepartmentFilter(''); }}>Clear filters</button>
            ) : status === 'active' && access.canManageTeams ? (
              <button type="button" className={btn.primary} onClick={() => open('edit')}><Plus className="h-4 w-4" /> Create the first team</button>
            ) : null
          }
        >
          {filtered
            ? 'Try another name, or pick a different department.'
            : status === 'active'
              ? access.canManageTeams ? 'Create a team with a leader and members from one department.' : 'Teams you lead or belong to appear here.'
              : 'Archived teams appear here, with their members and history kept.'}
        </Empty>
      ) : viewMode === 'cards' ? (
        <StaggerList className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teams.map((team) => (
            <StaggerItem key={team._id} className="flex">
              <TeamCard
                team={team}
                onEdit={(t) => open('edit', t)}
                onManageMembership={(t) => open('members', t)}
                onArchive={(t) => open('archive', t)}
                onRestore={(t) => open('restore', t)}
              />
            </StaggerItem>
          ))}
        </StaggerList>
      ) : (
        <section className={`${cardCls} overflow-x-auto`}>
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Leader</th>
                <th className="px-4 py-3 text-right">Members</th>
                <th className="px-4 py-3 text-right">Projects</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {teams.map((team) => {
                const archived = team.status === 'archived';
                return (
                  <tr key={team._id} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => navigate(`/projects/teams/${team._id}`)} className="text-left cursor-pointer">
                        <span className="block font-semibold text-slate-900 hover:text-[#049856] dark:text-white dark:hover:text-[#00C471]">{team.name}</span>
                        <span className="font-mono text-[11px] text-slate-400">{team.code}</span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{team.departmentId?.name || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        <Avatar name={team.leaderId?.name} src={team.leaderId?.avatar} size="sm" />
                        <span className="font-medium text-slate-900 dark:text-white">{team.leaderId?.name || 'Unassigned'}</span>
                        <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Leader" />
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">{activeOf(team).length}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {team.activeProjectsCount || 0}<span className="text-slate-400"> / {team.assignedProjectsCount || 0}</span>
                    </td>
                    <td className="px-4 py-3"><Chip meta={archived ? { label: 'Archived', tone: 'zinc' } : { label: 'Active', tone: 'emerald' }} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => navigate(`/projects/teams/${team._id}`)} title="Open team" aria-label={`Open ${team.name}`} className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></button>
                        {access.canManageTeams && !archived && (
                          <>
                            <button type="button" onClick={() => open('edit', team)} title="Edit team" aria-label={`Edit ${team.name}`} className={iconBtn}><Edit className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => open('members', team)} title="Manage members" aria-label={`Manage members of ${team.name}`} className={iconBtn}><UserPlus className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => open('archive', team)} title="Archive team" aria-label={`Archive ${team.name}`} className={iconBtn}><Archive className="h-3.5 w-3.5" /></button>
                          </>
                        )}
                        {access.canManageTeams && archived && (
                          <button type="button" onClick={() => open('restore', team)} title="Restore team" aria-label={`Restore ${team.name}`} className={iconBtn}><RotateCcw className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {meta.totalPages > 1 && (
        <nav className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400" aria-label="Pages">
          <span>Page {meta.page} of {meta.totalPages} · {meta.total} teams</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className={btn.quiet}>Previous</button>
            <button type="button" disabled={page >= meta.totalPages} onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))} className={btn.quiet}>Next</button>
          </div>
        </nav>
      )}

      {modal === 'edit' && <TeamModal isOpen onClose={close} team={selected} />}
      {modal === 'members' && selected && <TeamMembershipModal isOpen onClose={close} teamId={selected._id} />}
      {modal === 'archive' && selected && <TeamArchiveModal isOpen onClose={close} team={selected} />}
      {modal === 'restore' && selected && <TeamRestoreModal isOpen onClose={close} team={selected} />}
    </motion.div>
  );
};
