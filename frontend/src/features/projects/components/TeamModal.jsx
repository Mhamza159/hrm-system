/**
 * @file TeamModal.jsx
 * @description Dialog modal for creating or editing functional organizational teams.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Row 22.1/22.2)
 * - Design System: ELVARA Emerald (100% Light & Dark Mode Compatible)
 */

import React, { useState, useEffect } from 'react';
import { X, Users, Building2, Crown, ShieldAlert, Sparkles, Check, ChevronDown } from 'lucide-react';
import { useCreateTeamMutation, useUpdateTeamMutation } from '../teamsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';

export const TeamModal = ({ isOpen, onClose, team = null }) => {
  useModalDismiss(isOpen, onClose);
  const isEditing = Boolean(team);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [leaderId, setLeaderId] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const departments = deptRes?.data || [];

  const { data: empRes } = useGetEmployeesQuery({
    departmentId: departmentId || undefined,
    status: 'Active',
    limit: 200
  });
  const eligibleEmployees = extractArray(empRes);

  const [createTeam, { isLoading: isCreating }] = useCreateTeamMutation();
  const [updateTeam, { isLoading: isUpdating }] = useUpdateTeamMutation();
  const isSubmitting = isCreating || isUpdating;

  // Hydrate state when modal opens or team changes
  useEffect(() => {
    if (team) {
      setName(team.name || '');
      setCode(team.code || '');
      setDescription(team.description || '');
      setDepartmentId(team.departmentId?._id || team.departmentId || '');
      setLeaderId(team.leaderId?._id || team.leaderId || '');
      const existingActiveMemberIds = (team.members || [])
        .filter((m) => m.status === 'active')
        .map((m) => m.employeeId?._id || m.employeeId);
      setSelectedMemberIds(existingActiveMemberIds);
    } else {
      setName('');
      setCode('');
      setDescription('');
      setDepartmentId(departments[0]?._id || '');
      setLeaderId('');
      setSelectedMemberIds([]);
    }
  }, [team, isOpen, departments]);

  if (!isOpen) return null;

  // Auto-generate a clean team code from name if creating
  const handleNameChange = (val) => {
    setName(val);
    if (!isEditing && !code) {
      const generated = val
        .trim()
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase();
      if (generated.length >= 2) {
        setCode(`TEAM-${generated}`);
      }
    }
  };

  const toggleMemberSelection = (empId) => {
    setSelectedMemberIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error('Team name is required');
      return;
    }
    if (!code.trim()) {
      toast.error('Team code is required');
      return;
    }
    if (!departmentId) {
      toast.error('Please assign a department to this team');
      return;
    }
    if (!leaderId) {
      toast.error('Please designate a qualified Team Leader');
      return;
    }

    try {
      if (isEditing) {
        await updateTeam({
          id: team._id,
          name: name.trim(),
          description: description.trim(),
          leaderId
        }).unwrap();
        toast.success(`Team "${name}" updated successfully`);
      } else {
        const initialMembers = selectedMemberIds.map((id) => ({
          employeeId: id,
          role: id === leaderId ? 'Lead' : 'Member'
        }));

        await createTeam({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          description: description.trim(),
          departmentId,
          leaderId,
          members: initialMembers
        }).unwrap();
        toast.success(`Team "${name}" (${code}) chartered successfully`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to save team charter');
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
        className="relative w-full max-w-xl max-h-[calc(100vh-2.5rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Pinned Header */}
        <div className="flex items-center justify-between px-6 py-4.5 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {isEditing ? 'Edit Team Charter' : 'Charter New Team'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEditing
                  ? 'Update team parameters, leader designation, and scope'
                  : 'Establish a functional engineering or operational squad'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4.5">
            {/* Team Name & Code Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Team Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Core Platform Engineering"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Team Code <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. TEAM-CORE"
                  disabled={isEditing}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-60 transition-all"
                  required
                />
              </div>
            </div>

            {/* Department Selection */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Department <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setLeaderId('');
                    setSelectedMemberIds([]);
                  }}
                  disabled={isEditing}
                  className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-60 transition-all pr-10"
                  required
                >
                  <option value="">Select Department</option>
                  {departments.map((dept) => (
                    <option key={dept._id} value={dept._id}>
                      {dept.name} ({dept.code})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Team Leader Designation */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Team Leader <span className="text-rose-500">*</span>
                </label>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <Crown className="w-3 h-3" /> Designated Lead
                </span>
              </div>
              <div className="relative">
                <select
                  value={leaderId}
                  onChange={(e) => {
                    setLeaderId(e.target.value);
                    if (e.target.value && !selectedMemberIds.includes(e.target.value)) {
                      setSelectedMemberIds((prev) => [...prev, e.target.value]);
                    }
                  }}
                  className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all pr-10"
                  required
                >
                  <option value="">Select Team Leader</option>
                  {eligibleEmployees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.name} ({emp.employeeId || emp.code}) — {emp.designationId?.title || 'Staff'}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Team Description / Scope
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Core mission, technical stack focus, and squad responsibilities..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none"
              />
            </div>

            {/* Initial Members Selection (Only on Creation) */}
            {!isEditing && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Initial Team Members ({selectedMemberIds.length} selected)
                  </label>
                  <span className="text-[10px] text-slate-400">Can be refined later</span>
                </div>

                <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
                  {eligibleEmployees.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-3">
                      Select a department to view available staff
                    </p>
                  ) : (
                    eligibleEmployees.map((emp) => {
                      const isSelected = selectedMemberIds.includes(emp._id);
                      const isLeader = emp._id === leaderId;
                      return (
                        <div
                          key={emp._id}
                          onClick={() => !isLeader && toggleMemberSelection(emp._id)}
                          className={`flex items-center justify-between p-2 rounded-xl text-xs cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-[10px]">
                              {emp.name?.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <span className="font-medium text-slate-900 dark:text-white">
                                {emp.name}
                              </span>
                              <span className="text-[10px] text-slate-400 ml-1.5">
                                ({emp.employeeId || emp.code})
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {isLeader && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                LEADER
                              </span>
                            )}
                            <div
                              className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all ${
                                isSelected
                                  ? 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pinned Action Buttons Footer */}
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/50 dark:bg-slate-900/80 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting && <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />}
              {isEditing ? 'Save Changes' : 'Charter Team'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
