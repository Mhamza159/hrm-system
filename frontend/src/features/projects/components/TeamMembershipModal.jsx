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
  ShieldCheck,
  ChevronDown,
  AlertCircle
} from 'lucide-react';
import { useManageTeamMembershipMutation, useGetTeamByIdQuery } from '../teamsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';

export const TeamMembershipModal = ({ isOpen, onClose, teamId }) => {
  useModalDismiss(isOpen, onClose);
  const [activeTab, setActiveTab] = useState('roster'); // 'roster' | 'add' | 'history'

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[calc(100vh-2.5rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4.5 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  {team.name}
                </h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {team.code}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage team roster, roles, and membership audit history
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('roster')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === 'roster'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            Active Roster ({activeMembers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('add')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'add'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Member
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Audit History
          </button>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 overflow-y-auto p-6 min-h-[300px]">
          {/* TAB 1: ACTIVE ROSTER */}
          {activeTab === 'roster' && (
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/40 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>Independent Assignment Policy:</strong> Removing an employee from this team roster will <em>never</em> automatically delete or alter their existing project or task allocations.
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {activeMembers.map((member) => {
                  const emp = member.employeeId;
                  const isLeader = (emp?._id || emp) === (team.leaderId?._id || team.leaderId);

                  return (
                    <div
                      key={member._id || emp?._id}
                      className="p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-850 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-300 shrink-0">
                          {emp?.name?.slice(0, 2).toUpperCase() || 'EM'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                              {emp?.name}
                            </span>
                            {isLeader && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1">
                                <Crown className="w-2.5 h-2.5" /> LEAD
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 block truncate">
                            {emp?.email} • {emp?.employeeId || ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {/* Role Selector */}
                        <select
                          value={member.role || 'Member'}
                          onChange={(e) => handleRoleChange(emp?._id || emp, e.target.value)}
                          disabled={isLeader || isMutating}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-50"
                        >
                          <option value="Lead">Lead</option>
                          <option value="Senior">Senior</option>
                          <option value="Specialist">Specialist</option>
                          <option value="Member">Member</option>
                        </select>

                        {/* Remove Action */}
                        {!isLeader && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(member)}
                            disabled={isMutating}
                            title="Remove from team roster"
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: ADD MEMBER */}
          {activeTab === 'add' && (
            <form onSubmit={handleAddMember} className="space-y-4 max-w-lg mx-auto">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Select Department Employee <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all pr-10"
                    required
                  >
                    <option value="">Select Employee to Add</option>
                    {candidateEmployees.map((emp) => (
                      <option key={emp._id} value={emp._id}>
                        {emp.name} ({emp.employeeId || emp.code}) — {emp.designationId?.title || 'Staff'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Assigned Team Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                >
                  <option value="Member">Member</option>
                  <option value="Senior">Senior</option>
                  <option value="Specialist">Specialist</option>
                  <option value="Lead">Lead</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Addition Rationale / Notes (Recorded in Audit History)
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  placeholder="e.g. Transferred for Q4 product sprint delivery..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={isMutating}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  Confirm Member Addition
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: AUDIT HISTORY TIMELINE */}
          {activeTab === 'history' && (
            <div className="space-y-3">
              {(team.membershipHistory || []).length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">No historical records logged yet</p>
              ) : (
                <div className="space-y-2">
                  {team.membershipHistory
                    .slice()
                    .reverse()
                    .map((item, idx) => (
                      <div
                        key={item._id || idx}
                        className="p-3 rounded-2xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/30 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-md border ${
                                item.action === 'added'
                                  ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                                  : item.action === 'removed'
                                  ? 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                                  : 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                              }`}
                            >
                              {item.action}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {item.employeeId?.name || 'Staff Member'}
                            </span>
                          </div>
                          {item.reason && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                              "{item.reason}"
                            </p>
                          )}
                        </div>

                        <div className="text-right text-[10px] text-slate-400 shrink-0">
                          <div>{item.date ? new Date(item.date).toLocaleDateString() : ''}</div>
                          <div>By {item.changedBy?.name || 'Manager'}</div>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/50 dark:bg-slate-900/80 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
