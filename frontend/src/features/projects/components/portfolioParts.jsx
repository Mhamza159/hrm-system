/**
 * @file portfolioParts.jsx
 * @description Pieces of the project portfolio page: schedule health, stat tiles, the project
 * card (grid view) and row (list view), and the stacked member avatars.
 */

import React from 'react';
import { Calendar, Users, Shield, Pencil } from 'lucide-react';
import { Avatar, Progress, CountUp, cardCls, compact } from '../../../components/common/kit.jsx';
import { Chip, PROJECT_STATUS, TASK_PRIORITY } from './projectParts.jsx';

const DAY = 86_400_000;
const CLOSED = new Set(['completed', 'cancelled', 'archived']);

export const fmtDate = (d) => {
  if (!d) return '—';
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

/** Budget and rates come only to people who manage the project; members get neither key */
export const hasFinancials = (p) => p?.budgetPaisa !== undefined;

/**
 * Schedule health from dates and progress.
 * Overdue: end date passed while still open. At risk: progress trails elapsed time by over 20 points.
 */
export function projectHealth(p, now = Date.now()) {
  if (!p || CLOSED.has(p.status)) return null;
  if (p.status === 'on_hold') return { key: 'on_hold', label: 'On hold', tone: 'amber' };
  const end = p.endDate ? new Date(p.endDate).getTime() : null;
  if (end && end < now) return { key: 'overdue', label: `Overdue ${Math.ceil((now - end) / DAY)}d`, tone: 'rose' };
  const start = p.startDate ? new Date(p.startDate).getTime() : null;
  if (start && end && end > start && now > start) {
    const elapsed = ((now - start) / (end - start)) * 100;
    if (elapsed - (p.progress || 0) > 20) return { key: 'at_risk', label: 'At risk', tone: 'amber' };
  }
  return { key: 'on_track', label: 'On track', tone: 'emerald' };
}

/**
 * Everyone working on the project: people assigned directly plus the assigned team's leader and active members.
 * Each row: { emp, role, source: 'direct' | 'team', rate }. Direct assignment wins when someone is in both.
 */
export function projectPeople(p) {
  const rows = new Map();
  for (const m of p?.members || []) {
    const e = m.employeeId;
    if (e && typeof e === 'object') rows.set(String(e._id), { emp: e, role: m.projectRole || 'Member', source: 'direct', rate: m.customHourlyRatePaisa });
  }
  const team = p?.teamId && typeof p.teamId === 'object' ? p.teamId : null;
  if (team) {
    const lead = team.leaderId;
    if (lead && typeof lead === 'object' && !rows.has(String(lead._id))) rows.set(String(lead._id), { emp: lead, role: 'Team lead', source: 'team' });
    for (const m of team.members || []) {
      const e = m.employeeId;
      if (m.status && m.status !== 'active') continue;
      if (e && typeof e === 'object' && !rows.has(String(e._id))) rows.set(String(e._id), { emp: e, role: m.role || 'Team member', source: 'team' });
    }
  }
  return [...rows.values()];
}

const memberList = (p) => projectPeople(p).map((r) => r.emp);

export function AvatarStack({ people, max = 4 }) {
  if (!people.length) return <span className="text-xs text-slate-400">No members yet</span>;
  const extra = people.length - max;
  return (
    <div className="flex items-center">
      <div className="flex -space-x-2">
        {people.slice(0, max).map((e) => (
          <span key={e._id} title={e.name} className="rounded-full ring-2 ring-white dark:ring-[#111D17]">
            <Avatar name={e.name} size="sm" />
          </span>
        ))}
      </div>
      {extra > 0 && <span className="ms-2 text-xs font-medium text-slate-500 dark:text-slate-400">+{extra}</span>}
    </div>
  );
}

export function StatTile({ label, value, hint, tone = 'slate', format }) {
  const ink = { slate: 'text-slate-900 dark:text-white', rose: 'text-rose-600 dark:text-rose-400', amber: 'text-amber-600 dark:text-amber-400', emerald: 'text-emerald-600 dark:text-emerald-400', blue: 'text-sky-700 dark:text-sky-300' }[tone];
  return (
    <div className={`${cardCls} px-4 py-3.5`}>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold tracking-tight ${ink}`}>
        <CountUp value={value} format={format} />
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

function ProgressLine({ p }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{Math.round(p.progress || 0)}%</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400" title={p.progressMode === 'manual' ? 'Set by the project manager' : 'Calculated from completed tasks'}>
          {p.progressMode === 'manual' ? 'Manual' : 'Auto from tasks'}
        </span>
      </div>
      <Progress value={p.progress} tone={p.status === 'on_hold' ? 'amber' : 'emerald'} label={`${p.name} progress`} />
    </div>
  );
}

export function ProjectCard({ p, onOpen, onEdit }) {
  const health = projectHealth(p);
  const people = memberList(p);
  return (
    <article className={`${cardCls} group relative flex h-full flex-col gap-4 p-4 transition-colors hover:border-slate-300 dark:hover:border-[#24402F]`}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{p.code}</p>
          <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
            {/* Whole card is the click target via the stretched button; inner actions sit above it */}
            <button type="button" onClick={() => onOpen(p)} className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#00C471]/50 cursor-pointer">
              {p.name}
            </button>
          </h3>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {p.clientId?.companyName || 'No client'} · {p.departmentId?.name || 'No department'}
          </p>
        </div>
        {onEdit && (
          <button type="button" onClick={() => onEdit(p)} aria-label={`Edit ${p.name}`} title="Edit project" className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#13221B] dark:hover:text-slate-200 cursor-pointer">
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <Chip meta={PROJECT_STATUS[p.status]} />
        {health && health.key !== 'on_hold' && <Chip meta={health} />}
        {p.priority && p.priority !== 'medium' && <Chip meta={TASK_PRIORITY[p.priority]}>{TASK_PRIORITY[p.priority]?.label} priority</Chip>}
      </div>

      <ProgressLine p={p} />

      <dl className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-slate-500 dark:text-slate-400">Deadline</dt>
          <dd className={`mt-0.5 inline-flex items-center gap-1 font-medium ${health?.key === 'overdue' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-100'}`}>
            <Calendar className="h-3 w-3" />
            {fmtDate(p.endDate)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-slate-500 dark:text-slate-400">Team</dt>
          <dd className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-medium text-slate-800 dark:text-slate-100">
            <Shield className="h-3 w-3 shrink-0" />
            <span className="truncate">{p.teamId?.name || 'No team'}</span>
          </dd>
        </div>
        {hasFinancials(p) && p.budgetPaisa > 0 && (
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Budget</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-slate-800 dark:text-slate-100">
              {p.currency || 'PKR'} {compact(p.budgetPaisa)}
            </dd>
          </div>
        )}
      </dl>

      <footer className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 dark:border-[#1A3125]">
        <AvatarStack people={people} />
        <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <Users className="h-3 w-3" />
          {people.length}
        </span>
      </footer>
    </article>
  );
}

export function ProjectRow({ p, onOpen }) {
  const health = projectHealth(p);
  return (
    <tr className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B]" onClick={() => onOpen(p)}>
      <td className="px-4 py-3">
        <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(p); }} className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 rounded cursor-pointer">
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">{p.name}</span>
          <span className="block font-mono text-[11px] text-emerald-700 dark:text-emerald-400">{p.code}</span>
        </button>
      </td>
      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
        <span className="block">{p.clientId?.companyName || '—'}</span>
        <span className="block text-slate-400">{p.departmentId?.name || '—'}</span>
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap gap-1">
          <Chip meta={PROJECT_STATUS[p.status]} />
          {health && health.key !== 'on_hold' && health.key !== 'on_track' && <Chip meta={health} />}
        </div>
      </td>
      <td className="w-44 px-4 py-3"><ProgressLine p={p} /></td>
      <td className={`px-4 py-3 text-xs whitespace-nowrap ${health?.key === 'overdue' ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-slate-600 dark:text-slate-300'}`}>{fmtDate(p.endDate)}</td>
      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{p.teamId?.name || '—'}</td>
      <td className="px-4 py-3"><AvatarStack people={memberList(p)} max={3} /></td>
    </tr>
  );
}
