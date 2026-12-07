/**
 * @file TeamMembershipModal.jsx
 * @description Manage a team's members: change roles, remove (kept as inactive), add people from the
 * team's department, add former members back, and read the membership history.
 * Invariant: removing a member keeps their project and task assignments.
 */

import React, { useState } from 'react';
import { Users, UserPlus, Crown, History, Info, UserMinus, UserCog, Undo2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useManageTeamMembershipMutation, useGetTeamByIdQuery } from '../teamsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { extractArray } from '../../../lib/utils.js';
import { Dialog, Field, Avatar, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { fmtDate } from '../../recruitment/components/recruitmentParts.jsx';
import { useProjectAccess, Chip, tabBarCls, tabCls } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const ROLES = ['Member', 'Senior', 'Specialist', 'Lead'];
const idOf = (v) => String(v?._id || v || '');

const HISTORY = {
  added: { icon: UserPlus, verb: 'was added' },
  removed: { icon: UserMinus, verb: 'was removed' },
  role_changed: { icon: UserCog, verb: 'had their role changed' }
};

const subtitleOf = (emp) => [emp?.employeeCode, emp?.designationId?.title, emp?.email].filter(Boolean).join(' · ');

export const TeamMembershipModal = ({ isOpen, onClose, teamId, initialTab = 'roster' }) => {
  const [tab, setTab] = useState(initialTab); // 'roster' | 'add' | 'history'
  const [employeeId, setEmployeeId] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('Member');
  const [reason, setReason] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(null);
  const { canManageTeams } = useProjectAccess();

  const { data: teamRes, isLoading: isTeamLoading } = useGetTeamByIdQuery(teamId, { skip: !teamId || !isOpen });
  const team = teamRes?.data;
  const departmentId = idOf(team?.departmentId);
  // status 'Active' leaves out people who resigned, were terminated or suspended (the backend rejects them)
  const { data: empRes, isFetching: isEmpLoading } = useGetEmployeesQuery(
    { departmentId, status: 'Active', limit: 200 },
    { skip: !departmentId || !isOpen }
  );
  const [manageMembership, { isLoading: busy }] = useManageTeamMembershipMutation();

  const isArchived = team?.status === 'archived';
  const canEdit = canManageTeams && !isArchived;
  const members = team?.members || [];
  const activeMembers = members.filter((m) => m.status === 'active');
  const formerMembers = members.filter((m) => m.status === 'inactive');
  const activeIds = new Set(activeMembers.map((m) => idOf(m.employeeId)));
  const q = query.trim().toLowerCase();
  const candidates = extractArray(empRes)
    .filter((emp) => !activeIds.has(idOf(emp)))
    .filter((emp) => !q || [emp.name, emp.employeeCode, emp.designationId?.title].some((f) => String(f || '').toLowerCase().includes(q)));
  const leaderId = idOf(team?.leaderId);
  const history = (team?.membershipHistory || []).slice().reverse();

  const change = async (body, done) => {
    try {
      await manageMembership({ id: teamId, ...body }).unwrap();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Could not update the team. Try again.');
      return false;
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!employeeId) return;
    const who = candidates.find((c) => idOf(c) === employeeId)?.name || 'Member';
    const ok = await change({ action: 'add', employeeId, role, reason: reason.trim() || 'Added to the team' }, `${who} added as ${role}`);
    if (ok) {
      setEmployeeId('');
      setRole('Member');
      setReason('');
      setTab('roster');
    }
  };

  const tabs = [
    { value: 'roster', label: 'Members', icon: Users, count: activeMembers.length },
    ...(canEdit ? [{ value: 'add', label: 'Add member', icon: UserPlus }] : []),
    { value: 'history', label: 'History', icon: History, count: history.length }
  ];

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      busy={busy}
      icon={Users}
     
     
      title={team ? `Members of ${team.name}` : 'Team members'}
      subtitle={team ? `${team.departmentId?.name || 'Department'} · ${team.code}` : undefined}
      footer={
        <>
          <span className="mr-auto text-[11px] text-slate-400">Changes save right away</span>
          <button type="button" onClick={onClose} className={btn.quiet}>Done</button>
        </>
      }
    >
      {isTeamLoading || !team ? (
        <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-[#13221B]" />)}</div>
      ) : (
        <div className="space-y-4">
          <div role="tablist" aria-label="Team membership" className={tabBarCls}>
            {tabs.map(({ value, label, icon: Icon, count }) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={tabCls(tab === value)}>
                <Icon className="h-3.5 w-3.5" />{label}
                {count != null && <span className="rounded-full bg-black/10 px-1.5 text-[10px] tabular-nums dark:bg-white/10">{count}</span>}
              </button>
            ))}
          </div>

          {isArchived && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              This team is archived. Restore it to change its members.
            </p>
          )}

          {tab === 'roster' && (
            <div className="space-y-4">
              <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Removing someone keeps their project and task assignments. To remove the leader, pick a new leader in Edit team first.
              </p>
              {activeMembers.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">No members yet. Add people from the Add member tab.</p>
              ) : (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                  {activeMembers.map((m) => {
                    const emp = m.employeeId || {};
                    const id = idOf(emp);
                    const isLeader = id === leaderId;
                    return (
                      <li key={id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                        <Avatar name={emp.name} src={emp.avatar} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                            <span className="truncate">{emp.name || 'Staff member'}</span>
                            {isLeader && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Leader" />}
                            {emp.status && emp.status !== 'Active' && <Chip meta={{ label: emp.status, tone: 'rose' }} />}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitleOf(emp)}</p>
                        </div>
                        {canEdit ? (
                          <Select
                            aria-label={`Team role for ${emp.name}`}
                            value={m.role || 'Member'}
                            disabled={busy}
                            onChange={(e) => change({ action: 'role_changed', employeeId: id, role: e.target.value, reason: `Role changed to ${e.target.value}` }, `${emp.name} is now ${e.target.value}`)}
                            className={`${inputCls} !h-8 !w-32 !text-xs`}
                          >
                            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                          </Select>
                        ) : (
                          <Chip meta={{ label: m.role || 'Member', tone: 'slate' }} />
                        )}
                        {canEdit && !isLeader && (confirmRemove === id ? (
                          <span className="flex items-center gap-1">
                            <button type="button" disabled={busy} className={`${btn.danger} !h-8 !px-2.5`} onClick={async () => { setConfirmRemove(null); await change({ action: 'remove', employeeId: id, reason: 'Removed from the team' }, `${emp.name} removed`); }}>Remove</button>
                            <button type="button" className={btn.ghost} onClick={() => setConfirmRemove(null)}>Keep</button>
                          </span>
                        ) : (
                          <button type="button" disabled={busy} onClick={() => setConfirmRemove(id)} aria-label={`Remove ${emp.name}`} title="Remove from team" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 cursor-pointer">
                            <UserMinus className="h-4 w-4" />
                          </button>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              )}

              {formerMembers.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">Former members ({formerMembers.length})</h3>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-dashed border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                    {formerMembers.map((m) => {
                      const emp = m.employeeId || {};
                      const exited = emp.status && emp.status !== 'Active';
                      return (
                        <li key={idOf(emp)} className="flex items-center gap-3 px-3 py-2">
                          <span className="opacity-60"><Avatar name={emp.name} src={emp.avatar} size="sm" /></span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-slate-600 dark:text-slate-300">{emp.name || 'Staff member'}</p>
                            <p className="truncate text-xs text-slate-400">{[m.role, exited ? emp.status : 'Inactive'].join(' · ')}</p>
                          </div>
                          {canEdit && !exited && (
                            <button type="button" disabled={busy} className={btn.ghost} onClick={() => change({ action: 'add', employeeId: idOf(emp), role: m.role || 'Member', reason: 'Added back to the team' }, `${emp.name} added back`)}>
                              <Undo2 className="h-3.5 w-3.5" /> Add back
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === 'add' && canEdit && (
            <form onSubmit={handleAdd} className="space-y-4">
              <Field label="Employee" hint={`Active employees of ${team.departmentId?.name || 'this department'} who are not members yet.`}>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, code or designation" aria-label="Search employees" className={`${inputCls} pl-9`} />
                </div>
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-1 dark:border-[#1A3125]" role="listbox" aria-label="Employees">
                  {isEmpLoading ? (
                    <p className="py-6 text-center text-xs text-slate-400">Loading employees…</p>
                  ) : candidates.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      {q ? 'Nobody matches your search.' : 'Everyone active in this department is already a member.'}
                    </p>
                  ) : (
                    candidates.map((emp) => {
                      const on = idOf(emp) === employeeId;
                      return (
                        <button
                          key={idOf(emp)}
                          type="button"
                          role="option"
                          aria-selected={on}
                          onClick={() => setEmployeeId(idOf(emp))}
                          className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left cursor-pointer ${on ? 'bg-emerald-50 ring-1 ring-[#00C471] dark:bg-[#00C471]/10' : 'hover:bg-slate-50 dark:hover:bg-[#13221B]'}`}
                        >
                          <Avatar name={emp.name} src={emp.avatar} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">{emp.name}</span>
                            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{subtitleOf(emp)}</span>
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </Field>

              <Field label="Team role">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      aria-pressed={role === r}
                      className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer ${role === r ? 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:text-slate-300 dark:hover:bg-[#13221B]'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Note" optional htmlFor="tm-reason" hint="Shown in the membership history.">
                <textarea id="tm-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="e.g. Joining for the Q4 release" className={textareaCls} />
              </Field>

              <div className="flex justify-end">
                <button type="submit" disabled={busy || !employeeId} className={btn.primary}>
                  <UserPlus className="h-4 w-4" /> {busy ? 'Adding…' : 'Add to team'}
                </button>
              </div>
            </form>
          )}

          {tab === 'history' && (history.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No membership changes yet.</p>
          ) : (
            <ol className="space-y-2">
              {history.map((item, idx) => {
                const st = HISTORY[item.action] || HISTORY.role_changed;
                const Icon = st.icon;
                return (
                  <li key={item._id || idx} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3 text-xs dark:border-[#1A3125]">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300"><Icon className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0">
                      <p className="text-slate-700 dark:text-slate-200">
                        <span className="font-semibold text-slate-900 dark:text-white">{item.employeeId?.name || 'Staff member'}</span> {st.verb}
                        {item.previousRole && item.newRole && <> from <b>{item.previousRole}</b> to <b>{item.newRole}</b></>}
                        {!item.previousRole && item.newRole && item.action === 'added' && <> as <b>{item.newRole}</b></>}
                      </p>
                      {item.reason && <p className="mt-0.5 text-slate-500 dark:text-slate-400">{item.reason}</p>}
                      <p className="mt-0.5 text-slate-400">{fmtDate(item.date)} · by {item.changedBy?.name || item.changedBy?.email || 'System'}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          ))}
        </div>
      )}
    </Dialog>
  );
};
