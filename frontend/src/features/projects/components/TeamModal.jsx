/**
 * @file TeamModal.jsx
 * @description Enterprise Create/Edit Team Charter Modal with Rich Employee Identification & Selection.
 *
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Plan 42-15)
 * - Design System: ELVARA Emerald (100% Light & Dark Mode Compatible, Centered z-[100])
 * - Reuses shared PersonAvatar, DesignationBadge, RoleBadge, StatusBadge, ConfirmDialog.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Users,
  Building2,
  Crown,
  Search,
  Check,
  ChevronDown,
  AlertCircle,
  RefreshCw,
  UserMinus,
  ShieldCheck
} from 'lucide-react';
import { useCreateTeamMutation, useUpdateTeamMutation } from '../teamsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { RoleBadge } from '../../../components/common/RoleBadge.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { DesignationBadge } from '../../../components/common/DesignationBadge.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { toast } from 'sonner';

const getEmployeeRoleName = (emp) => emp?.userId?.roles?.[0]?.name || 'Employee';

const matchesEmployeeQuery = (emp, rawQuery) => {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const fields = [
    emp.name,
    emp.employeeCode,
    emp.designationId?.title,
    emp.departmentId?.name,
    emp.departmentId?.code,
    getEmployeeRoleName(emp),
    emp.status
  ];
  return fields.some((f) => String(f || '').toLowerCase().includes(q));
};

/**
 * Shared rich employee card used in both Leader and Member selectors and summaries.
 */
function EmployeeOptionCard({ emp, selected = false, isLeader = false, rightSlot = null, onClick }) {
  const roleName = getEmployeeRoleName(emp);
  const designation = emp.designationId?.title || 'Staff';
  const department = emp.departmentId?.name || 'Unassigned';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`flex items-start justify-between gap-3 p-3 rounded-2xl border transition-all ${
        onClick ? 'cursor-pointer' : ''
      } ${
        selected
          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/70'
          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:border-emerald-300/70 dark:hover:border-emerald-800/70'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <PersonAvatar name={emp.name} src={emp.avatar || emp.userId?.avatar} size="md" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {emp.name}
            </span>
            {isLeader && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <Crown className="w-2.5 h-2.5" /> Team Lead
              </span>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
              {emp.employeeCode || 'NO-ID'}
            </span>
            {' · '}
            {designation}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60">
              <Building2 className="w-2.5 h-2.5" />
              {department}
            </span>
            <DesignationBadge designation={emp.designationId} size="sm" />
            <RoleBadge role={roleName} size="sm" />
            <StatusBadge status={emp.status || 'Active'} />
          </div>
        </div>
      </div>

      {rightSlot && <div className="shrink-0 self-center">{rightSlot}</div>}
    </div>
  );
}

export const TeamModal = ({ isOpen, onClose, team = null }) => {
  const isEditing = Boolean(team);
  const { user } = useAuth();
  const userDeptId = user?.employeeId?.departmentId?._id || user?.employeeId?.departmentId || '';
  const isDeptScoped = useMemo(() => {
    const roles = (user?.roles || []).map((r) => (typeof r === 'string' ? r : r?.name));
    return roles.includes('Department Manager') && !roles.includes('Super Admin') && !roles.includes('HR Manager');
  }, [user]);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [leaderId, setLeaderId] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [leaderSearch, setLeaderSearch] = useState('');
  const [isLeaderPickerOpen, setIsLeaderPickerOpen] = useState(true);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(25);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !isOpen });
  const departments = extractArray(deptRes);

  const {
    data: empRes,
    isLoading: isEmployeesLoading,
    isError: isEmployeesError,
    refetch: refetchEmployees
  } = useGetEmployeesQuery(
    {
      departmentId: departmentId || undefined,
      status: 'Active',
      limit: 200
    },
    { skip: !isOpen }
  );
  const eligibleEmployees = extractArray(empRes);

  const [createTeam, { isLoading: isCreating }] = useCreateTeamMutation();
  const [updateTeam, { isLoading: isUpdating }] = useUpdateTeamMutation();
  const isSubmitting = isCreating || isUpdating;

  useEffect(() => {
    if (!isOpen) return;
    if (team) {
      setName(team.name || '');
      setCode(team.code || '');
      setDescription(team.description || '');
      setDepartmentId(team.departmentId?._id || team.departmentId || '');
      setLeaderId(team.leaderId?._id || team.leaderId || '');
      setIsLeaderPickerOpen(false);
      const existingIds = (team.members || [])
        .filter((m) => m.status === 'active')
        .map((m) => m.employeeId?._id || m.employeeId);
      setSelectedMemberIds(existingIds);
    } else {
      setName('');
      setCode('');
      setDescription('');
      setDepartmentId(isDeptScoped && userDeptId ? userDeptId : '');
      setLeaderId('');
      setSelectedMemberIds([]);
      setIsLeaderPickerOpen(true);
    }
    setLeaderSearch('');
    setMemberSearch('');
    setMemberRoleFilter('');
    setVisibleLimit(25);
    setShowUnsavedConfirm(false);
  }, [team, isOpen, isDeptScoped, userDeptId]);

  const isDirty = useMemo(() => {
    if (isEditing) return false;
    return Boolean(name.trim() || code.trim() || description.trim() || leaderId || selectedMemberIds.length > 0);
  }, [isEditing, name, code, description, leaderId, selectedMemberIds]);

  const requestClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setShowUnsavedConfirm(true);
    } else {
      onClose();
    }
  };

  useModalDismiss(isOpen && !showUnsavedConfirm, requestClose);

  const selectedLeader = useMemo(
    () => eligibleEmployees.find((e) => e._id === leaderId) || (team?.leaderId?._id === leaderId ? team.leaderId : null),
    [eligibleEmployees, leaderId, team]
  );

  const filteredLeaderCandidates = useMemo(
    () => eligibleEmployees.filter((emp) => matchesEmployeeQuery(emp, leaderSearch)),
    [eligibleEmployees, leaderSearch]
  );

  const nonLeaderMemberIds = useMemo(
    () => selectedMemberIds.filter((id) => id !== leaderId),
    [selectedMemberIds, leaderId]
  );

  const selectedMemberObjects = useMemo(
    () =>
      nonLeaderMemberIds
        .map((id) => eligibleEmployees.find((e) => e._id === id))
        .filter(Boolean),
    [nonLeaderMemberIds, eligibleEmployees]
  );

  const availableRoleOptions = useMemo(() => {
    const roles = new Set(eligibleEmployees.map((e) => getEmployeeRoleName(e)));
    return Array.from(roles);
  }, [eligibleEmployees]);

  const filteredMemberCandidates = useMemo(
    () =>
      eligibleEmployees.filter((emp) => {
        if (!matchesEmployeeQuery(emp, memberSearch)) return false;
        if (memberRoleFilter && getEmployeeRoleName(emp) !== memberRoleFilter) return false;
        return true;
      }),
    [eligibleEmployees, memberSearch, memberRoleFilter]
  );

  if (!isOpen) return null;

  const handleNameChange = (val) => {
    setName(val);
    if (!isEditing && !code) {
      const slug = val.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
      if (slug) setCode(`TEAM-${slug}`);
    }
  };

  const handleSelectLeader = (emp) => {
    setLeaderId(emp._id);
    setIsLeaderPickerOpen(false);
    setSelectedMemberIds((prev) => prev.filter((id) => id !== emp._id));
  };

  const toggleMemberSelection = (empId) => {
    if (empId === leaderId) return;
    setSelectedMemberIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const isFormValid = Boolean(name.trim().length >= 2 && code.trim().length >= 2 && departmentId && leaderId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid) {
      toast.error('Please complete Team Name, Code, Department, and Team Leader.');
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
        const membersPayload = nonLeaderMemberIds.map((empId) => ({
          employeeId: empId,
          role: 'Member'
        }));

        await createTeam({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          description: description.trim(),
          departmentId,
          leaderId,
          members: membersPayload
        }).unwrap();
        toast.success(`Team "${name}" chartered successfully!`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to save team charter');
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        onClick={requestClose}
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-3xl max-h-[calc(100vh-2rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        >
          {/* Pinned Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  {isEditing ? 'Edit Team Charter' : 'Create New Team'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEditing
                    ? 'Update team charter details and designated Team Leader'
                    : 'Configure team metadata, designate an eligible Team Leader, and select squad members'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* SECTION 1 — TEAM INFORMATION */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    1. Team Information
                  </h3>
                  <span className="text-[11px] text-slate-400">Required fields marked *</span>
                </div>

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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                          setIsLeaderPickerOpen(true);
                        }}
                        disabled={isEditing || (isDeptScoped && Boolean(userDeptId))}
                        className="w-full appearance-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-60 transition-all pr-10"
                        required
                      >
                        <option value="">All / Select Department</option>
                        {departments.map((dept) => (
                          <option key={dept._id} value={dept._id}>
                            {dept.name} ({dept.code})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Team Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Core mission and squad responsibilities..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    />
                  </div>
                </div>
              </section>

              {/* Loading / Error State for Employees */}
              {isEmployeesError && (
                <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Failed to load eligible employees from HRMS directory.</span>
                  </div>
                  <button
                    type="button"
                    onClick={refetchEmployees}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                  </button>
                </div>
              )}

              {/* SECTION 2 — TEAM LEADER SELECTION */}
              <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5 text-amber-500" />
                    2. Team Leader Selection <span className="text-rose-500">*</span>
                  </h3>
                  {selectedLeader && !isLeaderPickerOpen && (
                    <button
                      type="button"
                      onClick={() => setIsLeaderPickerOpen(true)}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Change Leader
                    </button>
                  )}
                </div>

                {/* Selected Leader Summary Card */}
                {selectedLeader && (
                  <EmployeeOptionCard
                    emp={selectedLeader}
                    selected
                    isLeader
                    rightSlot={
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" /> Selected
                      </span>
                    }
                  />
                )}

                {/* Searchable Leader Directory */}
                {isLeaderPickerOpen && (
                  <div className="space-y-2.5 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={leaderSearch}
                        onChange={(e) => setLeaderSearch(e.target.value)}
                        placeholder="Search leader by name, EMP-ID, designation, or department..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                      {isEmployeesLoading ? (
                        <div className="space-y-2">
                          {[1, 2].map((i) => (
                            <div key={i} className="h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
                          ))}
                        </div>
                      ) : filteredLeaderCandidates.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-4">
                          {departmentId
                            ? 'No active employees match your leader search.'
                            : 'Select a department or search to view eligible leaders.'}
                        </p>
                      ) : (
                        filteredLeaderCandidates.slice(0, 30).map((emp) => {
                          const isCurrentLeader = emp._id === leaderId;
                          return (
                            <EmployeeOptionCard
                              key={emp._id}
                              emp={emp}
                              selected={isCurrentLeader}
                              onClick={() => handleSelectLeader(emp)}
                              rightSlot={
                                <span
                                  className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${
                                    isCurrentLeader
                                      ? 'bg-emerald-500 text-white border-emerald-500'
                                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {isCurrentLeader ? 'Leader' : 'Select'}
                                </span>
                              }
                            />
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* SECTION 3 — TEAM MEMBERS SELECTION (Create Mode) */}
              {!isEditing && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      3. Team Members Selection ({nonLeaderMemberIds.length} selected)
                    </h3>
                    <span className="text-[11px] text-slate-400">Leader auto-included as Lead</span>
                  </div>

                  {/* Selected Members Summary */}
                  {selectedMemberObjects.length > 0 && (
                    <div className="p-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                      <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        Selected Squad Members ({selectedMemberObjects.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedMemberObjects.map((emp) => (
                          <EmployeeOptionCard
                            key={emp._id}
                            emp={emp}
                            selected
                            rightSlot={
                              <button
                                type="button"
                                onClick={() => toggleMemberSelection(emp._id)}
                                title={`Remove ${emp.name}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            }
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Search & Role Filter */}
                  <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search members by name, EMP-ID, designation, or department..."
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <select
                        value={memberRoleFilter}
                        onChange={(e) => setMemberRoleFilter(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="">All Roles</option>
                        {availableRoleOptions.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                      {isEmployeesLoading ? (
                        <div className="space-y-2">
                          {[1, 2, 3].map((i) => (
                            <div key={i} className="h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
                          ))}
                        </div>
                      ) : filteredMemberCandidates.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-4">
                          No employees match the current search or role filter.
                        </p>
                      ) : (
                        <>
                          {filteredMemberCandidates.slice(0, visibleLimit).map((emp) => {
                            const isLeader = emp._id === leaderId;
                            const isSelected = isLeader || nonLeaderMemberIds.includes(emp._id);
                            return (
                              <EmployeeOptionCard
                                key={emp._id}
                                emp={emp}
                                selected={isSelected}
                                isLeader={isLeader}
                                onClick={() => toggleMemberSelection(emp._id)}
                                rightSlot={
                                  <div
                                    className={`w-5 h-5 rounded-lg border flex items-center justify-center transition-all ${
                                      isSelected
                                        ? 'bg-emerald-500 border-emerald-500 text-white'
                                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                                    }`}
                                  >
                                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                  </div>
                                }
                              />
                            );
                          })}
                          {filteredMemberCandidates.length > visibleLimit && (
                            <button
                              type="button"
                              onClick={() => setVisibleLimit((v) => v + 25)}
                              className="w-full py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              Show more ({filteredMemberCandidates.length - visibleLimit} remaining)
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </section>
              )}
            </div>

            {/* Pinned Sticky Footer */}
            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedLeader ? `Leader: ${selectedLeader.name}` : 'No leader selected'}
                {!isEditing && ` · ${nonLeaderMemberIds.length} additional member(s)`}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !isFormValid}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {isSubmitting && (
                    <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  )}
                  {isEditing ? 'Save Changes' : 'Create Team'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showUnsavedConfirm}
        title="Discard Team Charter?"
        message="You have unsaved team details and employee selections. Closing now will discard them."
        confirmText="Discard"
        cancelText="Keep Editing"
        isDestructive
        onConfirm={() => {
          setShowUnsavedConfirm(false);
          onClose();
        }}
        onClose={() => setShowUnsavedConfirm(false)}
      />
    </>
  );
};
