/**
 * @file TeamMembershipModal.jsx
 * @description Dedicated Modal for Managing Team Roster, Member Roles & Audit Timeline.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Invariant: Removing a team member preserves project and task assignments.
 */

import React, { useState } from 'react';
import {
  X,
  Users,
  UserPlus,
  Trash2,
  Crown,
  History,
  ChevronDown,
  Info,
  UserMinus,
  UserCog
} from 'lucide-react';
import { useManageTeamMembershipMutation, useGetTeamByIdQuery } from '../teamsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';

const ROLES = ['Member', 'Senior', 'Specialist', 'Lead'];

const fieldCls =
  'h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/50 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 disabled:opacity-50';

const HISTORY = {
  added: { icon: UserPlus, verb: 'was added', dot: 'bg-emerald-500 text-white' },
  removed: { icon: UserMinus, verb: 'was removed', dot: 'bg-rose-500 text-white' },
  role_changed: { icon: UserCog, verb: 'had their role changed', dot: 'bg-amber-500 text-white' }
};

const Avatar = ({ person }) =>
  person?.avatar ? (
    <img src={person.avatar} alt={person.name} className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
  ) : (
    <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-[11px] font-bold shrink-0">
      {(person?.name || 'EM').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
    </div>
  );

export const TeamMembershipModal = ({ isOpen, onClose, teamId, initialTab = 'roster' }) => {
  useModalDismiss(isOpen, onClose);
  const [activeTab, setActiveTab] = useState(initialTab); // 'roster' | 'add' | 'history'

  // Add Member State
  const [employeeId, setEmployeeId] = useState('');
  const [role, setRole] = useState('Member');
  const [reason, setReason] = useState('');

  const { data: teamRes, isLoading: isTeamLoading } = useGetTeamByIdQuery(teamId, { skip: !teamId || !isOpen });
  const team = teamRes?.data;

  const departmentId = team?.departmentId?._id || team?.departmentId;
  const { data: empRes } = useGetEmployeesQuery(
    { departmentId, status: 'Active', limit: 200 },
    { skip: !departmentId || !isOpen }
  );
  const departmentEmployees = extractArray(empRes);

  const [manageMembership, { isLoading: isMutating }] = useManageTeamMembershipMutation();

  if (!isOpen || !team) return null;

  const activeMembers = (team.members || []).filter((m) => m.status === 'active');
  const activeEmployeeIds = new Set(activeMembers.map((m) => m.employeeId?._id || m.employeeId));
  const candidateEmployees = departmentEmployees.filter((emp) => !activeEmployeeIds.has(emp._id));

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!employeeId) {
      toast.error('Please select an employee to add');
      return;
    }

    try {
      await manageMembership({
        id: teamId,
        action: 'add',
        employeeId,
        role,
        reason: reason.trim() || 'Added through Roster Manager'
      }).unwrap();

      toast.success('Member successfully added to team roster');
      setEmployeeId('');
      setRole('Member');
      setReason('');
      setActiveTab('roster');
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to add team member');
    }
  };

  const handleRemoveMember = async (emp) => {
    const empId = emp.employeeId?._id || emp.employeeId;
    const empName = emp.employeeId?.name || 'this member';

    if (empId === (team.leaderId?._id || team.leaderId)) {
      toast.error('Cannot remove Team Leader. Please reassign the Leader before removing.');
      return;
    }

    if (!window.confirm(`Are you sure you want to remove ${empName} from team "${team.name}"? Existing project assignments remain preserved.`)) {
      return;
    }

    try {
      await manageMembership({
        id: teamId,
        action: 'remove',
        employeeId: empId,
        reason: 'Removed by manager'
      }).unwrap();

      toast.success(`${empName} removed from team roster`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to remove member');
    }
  };

  const handleRoleChange = async (empId, newRole) => {
    try {
      await manageMembership({
        id: teamId,
        action: 'role_changed',
        employeeId: empId,
        role: newRole,
        reason: `Role changed to ${newRole}`
      }).unwrap();

      toast.success(`Member role updated to ${newRole}`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to adjust role');
    }
  };

  const leaderId = String(team.leaderId?._id || team.leaderId || '');
  const selectedCandidate = candidateEmployees.find((emp) => emp._id === employeeId);
  const history = (team.membershipHistory || []).slice().reverse();

  const tabs = [
    { id: 'roster', label: 'Members', icon: Users, count: activeMembers.length },
    { id: 'add', label: 'Add Member', icon: UserPlus },
    { id: 'history', label: 'History', icon: History, count: history.length }
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-membership-title"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[calc(100vh-2rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="team-membership-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
                  Manage {team.name}
                </h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {team.code}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {team.departmentId?.name ? `${team.departmentId.name} · ` : ''}Add people, change their squad role or remove them
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 shrink-0">
          <div role="tablist" className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950/60">
            {tabs.map(({ id, label, icon: Icon, count }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === id
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                {count !== undefined && (
                  <span className={`min-w-5 px-1.5 rounded-full text-[10px] ${activeTab === id ? 'bg-emerald-50 dark:bg-emerald-950/60' : 'bg-slate-200/70 dark:bg-slate-800'}`}>
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 min-h-[320px]">
          {/* MEMBERS */}
          {activeTab === 'roster' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
                <Info className="w-4 h-4 shrink-0 text-slate-400" />
                <span>Removing someone from the team keeps their existing project and task assignments.</span>
              </div>

              {activeMembers.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-10">No active members yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {activeMembers.map((member) => {
                    const emp = member.employeeId || {};
                    const isLeader = String(emp._id || emp) === leaderId;
                    return (
                      <li key={member._id || emp._id} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar person={emp} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{emp.name || 'Staff member'}</span>
                              {isLeader && (
                                <span className="inline-flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                  <Crown className="w-3 h-3" /> Leader
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {[emp.designationId?.title, emp.employeeCode, emp.email].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isLeader ? (
                            <span className="w-[118px] text-right text-[11px] text-slate-400 pr-1" title="Change the leader from Edit Team">
                              Team leader
                            </span>
                          ) : (
                            <>
                              <select
                                aria-label={`Squad role for ${emp.name}`}
                                value={member.role || 'Member'}
                                onChange={(e) => handleRoleChange(emp._id || emp, e.target.value)}
                                disabled={isMutating}
                                className={`${fieldCls} w-[118px] px-2.5`}
                              >
                                {ROLES.map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(member)}
                                disabled={isMutating}
                                title="Remove from team"
                                aria-label={`Remove ${emp.name} from team`}
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {isLeader && <span className="w-8" aria-hidden="true" />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* ADD MEMBER */}
          {activeTab === 'add' && (
            <form onSubmit={handleAddMember} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="tm-employee" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Employee <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="tm-employee"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className={`${fieldCls} w-full appearance-none pl-3.5 pr-10`}
                    required
                  >
                    <option value="">
                      {candidateEmployees.length ? 'Select an employee' : 'Everyone in this department is already a member'}
                    </option>
                    {candidateEmployees.map((emp) => (
                      <option key={emp._id} value={emp._id}>
                        {emp.name} ({emp.employeeCode || '—'}) — {emp.designationId?.title || emp.designation || 'Staff'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="text-[11px] text-slate-400">
                  Only active employees of {team.departmentId?.name || 'this team\'s department'} who are not already members are listed.
                </p>
              </div>

              {selectedCandidate && (
                <div className="flex items-center gap-3 p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <Avatar person={selectedCandidate} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{selectedCandidate.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {[selectedCandidate.designationId?.title, selectedCandidate.employeeCode, selectedCandidate.email].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Squad role</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      aria-pressed={role === r}
                      className={`h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        role === r
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tm-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Note <span className="font-normal text-slate-400">(optional, shown in History)</span>
                </label>
                <textarea
                  id="tm-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  placeholder="e.g. Joining for the Q4 release"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating || !employeeId}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <UserPlus className="w-4 h-4" />
                  {isMutating ? 'Adding…' : 'Add to team'}
                </button>
              </div>
            </form>
          )}

          {/* HISTORY */}
          {activeTab === 'history' && (
            history.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">No membership changes yet.</p>
            ) : (
              <ol className="relative space-y-3 pl-9 before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
                {history.map((item, idx) => {
                  const st = HISTORY[item.action] || HISTORY.role_changed;
                  const Icon = st.icon;
                  return (
                    <li key={item._id || idx} className="relative">
                      <span className={`absolute -left-9 top-2.5 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${st.dot}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <p className="text-slate-700 dark:text-slate-200">
                            <span className="font-semibold text-slate-900 dark:text-white">{item.employeeId?.name || 'Staff member'}</span>{' '}
                            {st.verb}
                            {item.previousRole && item.newRole && (
                              <> from <span className="font-semibold">{item.previousRole}</span> to <span className="font-semibold">{item.newRole}</span></>
                            )}
                            {!item.previousRole && item.newRole && item.action === 'added' && (
                              <> as <span className="font-semibold">{item.newRole}</span></>
                            )}
                          </p>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            {item.date ? new Date(item.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}
                          </span>
                        </div>
                        {item.reason && <p className="mt-1 text-[11px] italic text-slate-500 dark:text-slate-400">“{item.reason}”</p>}
                        <p className="mt-1 text-[11px] text-slate-400">by {item.changedBy?.name || item.changedBy?.email || 'System'}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 shrink-0 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400">Changes are saved instantly</span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
