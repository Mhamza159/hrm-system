/**
 * @file TeamDetailPage.jsx
 * @description One team: header with actions, KPI tiles, workload per member, members (active and former),
 * the team's projects and tasks, membership history, files, activity and discussion.
 * Every write control is gated by useProjectAccess().canManageTeams; the backend still enforces scope.
 */

import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import {
  Users, Building2, Crown, Briefcase, History, UserPlus, ShieldAlert, Search, CheckCircle2, AlertTriangle,
  FileText, Activity, UserCog, UserMinus, ChevronRight, Edit, Archive, RotateCcw, ListChecks, MessageSquare,
  LayoutDashboard, Undo2
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetTeamDashboardQuery, useGetTeamByIdQuery, useGetMyTeamTasksQuery, useManageTeamMembershipMutation
} from '../teamsApi.js';
import { TeamModal } from '../components/TeamModal.jsx';
import { TeamMembershipModal } from '../components/TeamMembershipModal.jsx';
import { TeamArchiveModal } from '../components/TeamArchiveModal.jsx';
import { TeamRestoreModal } from '../components/TeamRestoreModal.jsx';
import AttachmentList from '../components/AttachmentList.jsx';
import ActivityTimeline from '../components/ActivityTimeline.jsx';
import CommentThread from '../components/CommentThread.jsx';
import { useProjectAccess, Chip, TASK_STATUS, TASK_PRIORITY, PROJECT_STATUS, SERIES, pct } from '../components/projectParts.jsx';
import { Stat, Empty, Tabs, fmtDate, fmtDateTime } from '../../recruitment/components/recruitmentParts.jsx';
import { Panel } from '../../recruitment/components/recruitmentCharts.jsx';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { Avatar, Progress, btn, inputCls, cardCls, CountUp, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { Select } from '../../../components/common/Select.jsx';

const TEAM_ROLES = ['Member', 'Senior', 'Specialist', 'Lead'];
const idOf = (v) => String(v?._id || v || '');
const NONE = [];
const OPEN = new Set(['todo', 'in_progress', 'in_review', 'blocked']);

const HISTORY_STYLES = {
  added: { icon: UserPlus, verb: 'joined the team', meta: { label: 'Added', tone: 'emerald' } },
  removed: { icon: UserMinus, verb: 'left the team', meta: { label: 'Removed', tone: 'rose' } },
  role_changed: { icon: UserCog, verb: 'changed role', meta: { label: 'Role changed', tone: 'amber' } }
};

const errMsg = (err, fallback) => err?.data?.message || err?.message || fallback;

/** Open and overdue tasks per active member, from the team's task list */
function useWorkload(members, tasks) {
  return useMemo(() => {
    const now = Date.now();
    return members
      .map((m) => {
        const id = idOf(m.employeeId);
        const mine = tasks.filter((t) => OPEN.has(t.status) && (t.assigneeIds || []).some((a) => idOf(a) === id));
        const overdue = mine.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < now).length;
        return { name: m.employeeId?.name || 'Member', onTrack: mine.length - overdue, overdue, open: mine.length };
      })
      .sort((a, b) => b.open - a.open);
  }, [members, tasks]);
}

function WorkloadChart({ rows, tasksError }) {
  const isDark = useIsDark();
  const [aqua, , orange] = SERIES[isDark ? 'dark' : 'light'];
  const ink = isDark ? '#94a3b8' : '#64748b';
  const grid = isDark ? '#1A3125' : '#eef2f6';
  const hasData = rows.some((r) => r.open > 0);
  return (
    <Panel title="Workload per member" subtitle="Open tasks on this team's projects (to do, in progress, in review, blocked).">
      <div className="px-3 pb-4">
        {tasksError ? (
          <p className="px-2 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Only the team leader and members can see the team's tasks, so workload is not available to you.
          </p>
        ) : !hasData ? (
          <p className="px-2 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No open tasks are assigned to members yet. Workload appears once tasks on this team's projects get assignees.
          </p>
        ) : (
          <div style={{ height: Math.max(160, rows.length * 34 + 48) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barSize={14}>
                <CartesianGrid horizontal={false} stroke={grid} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: ink, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fill: ink, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }}
                  contentStyle={{ background: isDark ? '#111D17' : '#fff', border: `1px solid ${grid}`, borderRadius: 8, fontSize: 12, color: ink }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: ink }} iconType="circle" iconSize={8} />
                <Bar dataKey="onTrack" name="On track" stackId="w" fill={aqua} radius={[4, 0, 0, 4]} />
                <Bar dataKey="overdue" name="Overdue" stackId="w" fill={orange} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Panel>
  );
}

function TaskBreakdown({ stats }) {
  const rows = [
    ['To do', stats.todo, 'slate'],
    ['In progress', stats.inProgress, 'blue'],
    ['In review', stats.inReview, 'violet'],
    ['Done', stats.completed, 'emerald']
  ];
  return (
    <Panel title="Tasks by stage" subtitle={`${stats.total} tasks across the team's projects`}>
      <div className="space-y-3 px-5 pb-5">
        {stats.total === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">No tasks yet. Tasks created on the team's projects show up here.</p>
        ) : (
          rows.map(([label, n, tone]) => (
            <div key={label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <Chip meta={{ label, tone }} />
                <span className="tabular-nums text-slate-600 dark:text-slate-300">
                  {n} <span className="text-slate-400">· {Math.round((n / stats.total) * 100)}%</span>
                </span>
              </div>
              <Progress value={(n / stats.total) * 100} label={label} tone={tone === 'blue' ? 'blue' : 'emerald'} />
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}

function MemberRow({ member, isLeader, canManage, busy, onRole, onRemove }) {
  const emp = member.employeeId || {};
  const [confirming, setConfirming] = useState(false);
  const exited = emp.status && emp.status !== 'Active';
  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={emp.name} src={emp.avatar} size="sm" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <span className="truncate">{emp.name || 'Staff member'}</span>
            {isLeader && <Chip meta={{ label: 'Leader', tone: 'amber' }} />}
            {exited && <Chip meta={{ label: emp.status, tone: 'rose' }} />}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {[emp.employeeCode, emp.designationId?.title, emp.shiftId?.name].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
      </div>
      <span className="shrink-0 text-xs text-slate-400">Joined {fmtDate(member.joinedAt)}</span>
      <div className="flex shrink-0 items-center gap-2">
        {canManage ? (
          <Select
            aria-label={`Team role for ${emp.name}`}
            value={member.role || 'Member'}
            disabled={busy}
            onChange={(e) => onRole(member, e.target.value)}
            className={`${inputCls} !h-8 !w-32 !text-xs`}
          >
            {TEAM_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
        ) : (
          <Chip meta={{ label: member.role || 'Member', tone: 'slate' }} />
        )}
        {canManage && !isLeader && (
          confirming ? (
            <span className="flex items-center gap-1">
              <button type="button" disabled={busy} onClick={() => { setConfirming(false); onRemove(member); }} className={`${btn.danger} !h-8 !px-2.5`}>Remove</button>
              <button type="button" onClick={() => setConfirming(false)} className={btn.ghost}>Keep</button>
            </span>
          ) : (
            <button type="button" disabled={busy} onClick={() => setConfirming(true)} aria-label={`Remove ${emp.name} from team`} title="Remove from team" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 cursor-pointer">
              <UserMinus className="h-4 w-4" />
            </button>
          )
        )}
      </div>
    </div>
  );
}

export const TeamDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const access = useProjectAccess();
  const enter = useSafeMotion();

  const [tab, setTab] = useState('overview');
  const [modal, setModal] = useState(null); // 'edit' | 'roster' | 'add' | 'archive' | 'restore'
  const [memberSearch, setMemberSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  const { data: dashboardRes, isLoading, isFetching, refetch, error } = useGetTeamDashboardQuery(id);
  const { data: teamRes } = useGetTeamByIdQuery(id);
  const { data: tasksRes, isError: tasksError } = useGetMyTeamTasksQuery(id);
  const [manageMembership, { isLoading: busy }] = useManageTeamMembershipMutation();

  const data = dashboardRes?.data;
  const team = data?.team;
  const fullTeam = teamRes?.data; // carries every member (including removed ones) and the raw ids TeamModal needs
  const metrics = data?.metrics || {};
  const projects = data?.projects || [];
  const stats = metrics.taskStats || { total: 0, todo: 0, inProgress: 0, inReview: 0, completed: 0, overdue: 0, completionRate: 0 };
  const members = team?.members || NONE;
  const leaderId = idOf(team?.leader);
  const formerMembers = (fullTeam?.members || []).filter((m) => m.status === 'inactive');
  const history = team?.recentHistory || NONE;
  const tasks = tasksRes?.data?.tasks || NONE;
  const seesAllTasks = tasksRes?.data?.canViewAllTeamTasks;
  const workload = useWorkload(members, tasks);
  const isArchived = team?.status === 'archived';
  const canManage = access.canManageTeams && !isArchived;

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      [m.employeeId?.name, m.employeeId?.employeeCode, m.employeeId?.designationId?.title, m.role].some((f) => String(f || '').toLowerCase().includes(q))
    );
  }, [members, memberSearch]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => [h.employeeId?.name, h.employeeId?.employeeCode, h.changedBy?.name, h.reason].some((f) => String(f || '').toLowerCase().includes(q)));
  }, [history, historySearch]);

  const change = async (body, done) => {
    try {
      await manageMembership({ id: team._id, ...body }).unwrap();
      toast.success(done);
    } catch (err) {
      toast.error(errMsg(err, 'Could not update the team. Try again.'));
    }
  };
  const onRole = (m, role) =>
    change({ action: 'role_changed', employeeId: idOf(m.employeeId), role, reason: `Role changed to ${role}` }, `${m.employeeId?.name || 'Member'} is now ${role}`);
  const onRemove = (m) =>
    change({ action: 'remove', employeeId: idOf(m.employeeId), reason: 'Removed from the team page' }, `${m.employeeId?.name || 'Member'} removed from the team`);
  const onAddBack = (m) =>
    change({ action: 'add', employeeId: idOf(m.employeeId), role: m.role || 'Member', reason: 'Added back to the team' }, `${m.employeeId?.name || 'Member'} added back`);

  if (isLoading && !data) return <ScreenSkeleton variant="dashboard" />;

  if (!team) {
    return (
      <div className="space-y-4">
        <BackButton fallback="/projects/teams" />
        <Empty icon={ShieldAlert} title={error?.status === 403 ? 'You cannot open this team' : 'Team not found'}>
          {error?.status === 403 ? errMsg(error, 'This team is outside your department.') : 'It may have been deleted. Go back to the team list to pick another one.'}
        </Empty>
      </div>
    );
  }

  const tabs = [
    { value: 'overview', label: 'Overview', icon: LayoutDashboard },
    { value: 'members', label: 'Members', icon: Users, count: members.length },
    { value: 'projects', label: 'Projects', icon: Briefcase, count: projects.length },
    { value: 'tasks', label: 'Tasks', icon: ListChecks, count: tasksError ? undefined : tasks.length },
    { value: 'history', label: 'History', icon: History },
    { value: 'files', label: 'Files', icon: FileText },
    { value: 'activity', label: 'Activity', icon: Activity },
    { value: 'discussion', label: 'Discussion', icon: MessageSquare }
  ];

  const projectList = (list) =>
    list.length === 0 ? (
      <Empty icon={Briefcase} title="No projects yet">
        Assign this team to a project from the project's settings, or add its members to a project team.
      </Empty>
    ) : (
      <StaggerList className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((p) => (
          <StaggerItem key={p._id}>
            <button
              type="button"
              onClick={() => navigate(`/projects/tasks?projectId=${p._id}`)}
              className={`${cardCls} group flex w-full flex-col gap-3 p-4 text-left transition-colors hover:border-[#00C471]/50 cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">{p.code}</span>
                <Chip meta={PROJECT_STATUS[p.status]}>{PROJECT_STATUS[p.status] ? undefined : p.status}</Chip>
              </div>
              <p className="line-clamp-1 text-sm font-semibold text-slate-900 group-hover:text-[#049856] dark:text-white dark:group-hover:text-[#00C471]">{p.name}</p>
              {p.managerId?.name && <p className="text-xs text-slate-500 dark:text-slate-400">Manager: {p.managerId.name}</p>}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Progress</span>
                  <span className="tabular-nums">{p.progress || 0}%</span>
                </div>
                <Progress value={p.progress || 0} label={`${p.name} progress`} />
              </div>
              <span className="flex items-center gap-0.5 text-xs font-semibold text-[#049856] dark:text-[#00C471]">
                View tasks <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </StaggerItem>
        ))}
      </StaggerList>
    );

  return (
    <motion.div {...enter} className="space-y-6">
      <BackButton fallback="/projects/teams" />

      {/* Header */}
      <header className={`${cardCls} flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between`}>
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-50 text-[#049856] dark:bg-[#00C471]/15 dark:text-[#00C471]">
            <Users className="h-6 w-6" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">{team.name}</h1>
              <span className="rounded-md border border-slate-200 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:border-[#1A3125] dark:text-slate-300">{team.code}</span>
              <Chip meta={isArchived ? { label: 'Archived', tone: 'zinc' } : { label: 'Active', tone: 'emerald' }} />
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" />{team.department?.name || 'No department'}</span>
              <span className="flex items-center gap-1.5"><Crown className="h-3.5 w-3.5 text-amber-500" />Led by {team.leader?.name || 'nobody yet'}</span>
              <span>Since {fmtDate(team.createdAt)}</span>
            </p>
            {team.description && <p className="max-w-2xl text-xs leading-5 text-slate-600 dark:text-slate-400">{team.description}</p>}
            {isArchived && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Archived {fmtDate(team.archivedAt)}{team.archiveReason ? `: ${team.archiveReason}` : ''}. Restore it to change members.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {access.canManageTeams && !isArchived && (
            <>
              <button type="button" onClick={() => setModal('edit')} disabled={!fullTeam} className={btn.quiet}><Edit className="h-3.5 w-3.5" /> Edit team</button>
              <button type="button" onClick={() => setModal('archive')} className={btn.quiet}><Archive className="h-3.5 w-3.5" /> Archive</button>
              <button type="button" onClick={() => setModal('add')} className={btn.primary}><UserPlus className="h-4 w-4" /> Add member</button>
            </>
          )}
          {access.canManageTeams && isArchived && (
            <button type="button" onClick={() => setModal('restore')} className={btn.primary}><RotateCcw className="h-4 w-4" /> Restore team</button>
          )}
        </div>
      </header>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Users} tone="emerald" label="Active members" value={<CountUp value={metrics.totalMembers || 0} />} hint={formerMembers.length ? `${formerMembers.length} former` : 'Leader included'} />
        <Stat icon={Briefcase} tone="blue" label="Projects" value={<CountUp value={metrics.assignedProjectsCount || 0} />} hint={`${metrics.activeProjectsCount || 0} active`} />
        <Stat icon={CheckCircle2} tone="emerald" label="Tasks done" value={stats.total ? pct(stats.completionRate) : '—'} hint={stats.total ? `${stats.completed} of ${stats.total}` : 'No tasks yet'} />
        <Stat icon={AlertTriangle} tone={stats.overdue ? 'rose' : 'slate'} label="Overdue tasks" value={<CountUp value={stats.overdue || 0} />} hint={stats.overdue ? 'Past their due date' : 'Nothing overdue'} />
      </div>

      <div className="overflow-x-auto pb-1">
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="team-detail" />
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2"><WorkloadChart rows={workload} tasksError={tasksError} /></div>
          <TaskBreakdown stats={stats} />
          <div className="xl:col-span-3">
            <Panel title="Active projects" subtitle="Projects in progress for this team">
              <div className="px-5 pb-5">{projectList(projects.filter((p) => ['active', 'in_progress'].includes(p.status)))}</div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'members' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} placeholder="Search by name, code, designation or role" aria-label="Search members" className={`${inputCls} pl-9`} />
            </div>
            {canManage && (
              <button type="button" onClick={() => setModal('roster')} className={btn.quiet}><UserCog className="h-3.5 w-3.5" /> Manage members</button>
            )}
          </div>
          <section className={cardCls}>
            {filteredMembers.length === 0 ? (
              <div className="p-4">
                <Empty icon={Users} title={members.length ? 'No member matches your search' : 'No members yet'}>
                  {members.length ? 'Try another name or clear the search.' : canManage ? 'Add people from this team\'s department.' : 'Members appear here once a manager adds them.'}
                </Empty>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {filteredMembers.map((m) => (
                  <MemberRow key={idOf(m.employeeId)} member={m} isLeader={idOf(m.employeeId) === leaderId} canManage={canManage} busy={busy} onRole={onRole} onRemove={onRemove} />
                ))}
              </div>
            )}
          </section>
          {formerMembers.length > 0 && (
            <section className={cardCls}>
              <header className="px-4 pt-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Former members</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Removed from the team. Their project and task history is kept.</p>
              </header>
              <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {formerMembers.map((m) => {
                  const emp = m.employeeId || {};
                  const exited = emp.status && emp.status !== 'Active';
                  return (
                    <li key={idOf(emp)} className="flex items-center gap-3 px-4 py-3">
                      <span className="opacity-60"><Avatar name={emp.name} src={emp.avatar} size="sm" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-600 dark:text-slate-300">{emp.name || 'Staff member'}</p>
                        <p className="truncate text-xs text-slate-400">{[emp.employeeCode, m.role, exited ? emp.status : null].filter(Boolean).join(' · ')}</p>
                      </div>
                      <Chip meta={{ label: 'Inactive', tone: 'zinc' }} />
                      {canManage && !exited && (
                        <button type="button" disabled={busy} onClick={() => onAddBack(m)} className={btn.ghost}><Undo2 className="h-3.5 w-3.5" /> Add back</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      {tab === 'projects' && projectList(projects)}

      {tab === 'tasks' && (
        <section className={cardCls}>
          {tasksError ? (
            <div className="p-4">
              <Empty icon={ListChecks} title="Team tasks are visible to the leader and members">
                Open a project from the Projects tab to see its tasks.
              </Empty>
            </div>
          ) : tasks.length === 0 ? (
            <div className="p-4">
              <Empty icon={ListChecks} title="No tasks yet">Tasks created on projects assigned to this team appear here.</Empty>
            </div>
          ) : (
            <>
              {seesAllTasks === false && (
                <p className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">You see the tasks assigned to you.</p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                      <th className="px-4 py-2.5">Task</th>
                      <th className="px-4 py-2.5">Project</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Priority</th>
                      <th className="px-4 py-2.5">Assignees</th>
                      <th className="px-4 py-2.5">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                    {tasks.map((t) => {
                      const late = OPEN.has(t.status) && t.dueDate && new Date(t.dueDate) < new Date();
                      return (
                        <tr key={t._id} onClick={() => navigate(`/projects/tasks?projectId=${idOf(t.projectId)}`)} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#13221B]">
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-slate-900 dark:text-white">{t.title}</p>
                            {t.taskCode && <p className="font-mono text-[11px] text-slate-400">{t.taskCode}</p>}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{t.projectId?.name || '—'}</td>
                          <td className="px-4 py-2.5"><Chip meta={TASK_STATUS[t.status]}>{TASK_STATUS[t.status] ? undefined : t.status}</Chip></td>
                          <td className="px-4 py-2.5"><Chip meta={TASK_PRIORITY[t.priority]}>{TASK_PRIORITY[t.priority] ? undefined : t.priority || '—'}</Chip></td>
                          <td className="px-4 py-2.5">
                            <div className="flex -space-x-1.5">
                              {(t.assigneeIds || []).slice(0, 4).map((a) => (
                                <span key={idOf(a)} title={a.name} className="rounded-full ring-2 ring-white dark:ring-[#111D17]"><Avatar name={a.name} src={a.avatar} size="sm" /></span>
                              ))}
                              {!(t.assigneeIds || []).length && <span className="text-slate-400">Unassigned</span>}
                            </div>
                          </td>
                          <td className={`px-4 py-2.5 whitespace-nowrap ${late ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                            {fmtDate(t.dueDate)}{late ? ' · overdue' : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'history' && (
        <section className={`${cardCls} p-4 space-y-4`}>
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Search by member, who changed it or reason" aria-label="Search history" className={`${inputCls} pl-9`} />
          </div>
          {filteredHistory.length === 0 ? (
            <Empty icon={History} title={history.length ? 'No change matches your search' : 'No membership changes yet'}>
              {history.length ? 'Try another name.' : 'Adds, removals and role changes are recorded here.'}
            </Empty>
          ) : (
            <ol className="space-y-2">
              {filteredHistory.map((h, i) => {
                const s = HISTORY_STYLES[h.action] || HISTORY_STYLES.role_changed;
                const Icon = s.icon;
                return (
                  <li key={h._id || i} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3 dark:border-[#1A3125]">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300"><Icon className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="text-slate-700 dark:text-slate-200">
                        <span className="font-semibold text-slate-900 dark:text-white">{h.employeeId?.name || 'Staff member'}</span> {s.verb}
                        {h.previousRole && h.newRole && <> from <b>{h.previousRole}</b> to <b>{h.newRole}</b></>}
                        {!h.previousRole && h.newRole && h.action === 'added' && <> as <b>{h.newRole}</b></>}
                      </p>
                      {h.reason && <p className="mt-0.5 text-slate-500 dark:text-slate-400">{h.reason}</p>}
                      <p className="mt-0.5 text-slate-400">{fmtDateTime(h.date)} · by {h.changedBy?.name || h.changedBy?.email || 'System'}</p>
                    </div>
                    <Chip meta={s.meta} />
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      {tab === 'files' && (
        <section className={`${cardCls} p-4`}><AttachmentList entityType="Team" entityId={team._id} title="Team files" /></section>
      )}

      {tab === 'activity' && (
        <section className={`${cardCls} p-4`}><ActivityTimeline targetType="team" targetId={team._id} title="Team activity" /></section>
      )}

      {tab === 'discussion' && (
        <section className={`${cardCls} p-4`}><CommentThread entityType="Team" entityId={team._id} /></section>
      )}

      {modal === 'edit' && fullTeam && <TeamModal isOpen onClose={() => setModal(null)} team={fullTeam} />}
      {(modal === 'roster' || modal === 'add') && (
        <TeamMembershipModal isOpen initialTab={modal === 'add' ? 'add' : 'roster'} onClose={() => setModal(null)} teamId={team._id} />
      )}
      {modal === 'archive' && <TeamArchiveModal isOpen onClose={() => setModal(null)} team={team} />}
      {modal === 'restore' && <TeamRestoreModal isOpen onClose={() => setModal(null)} team={team} />}
    </motion.div>
  );
};

export default TeamDetailPage;
