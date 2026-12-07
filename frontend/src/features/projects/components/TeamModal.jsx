/**
 * @file TeamModal.jsx
 * @description Create / edit a team: details, a leader and (on create) members, all picked from the
 * team's department. Built on the kit Dialog so Escape closes only the top-most layer.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Users, Search, Check, AlertCircle, RefreshCw, UserMinus, ShieldCheck, Crown } from 'lucide-react';
import { useCreateTeamMutation, useUpdateTeamMutation } from '../teamsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetEmployeesQuery, useGetMyProfileQuery } from '../../employees/employeesApi.js';
import { useProjectAccess } from './projectParts.jsx';
import { extractArray } from '../../../lib/utils.js';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { EmployeeOptionCard, getEmployeeRoleName, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { toast } from 'sonner';
import { Select } from '../../../components/common/Select.jsx';

const pickerBox = 'space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1A3125] dark:bg-[#0A110D]';
const pickerInput =
  'w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#00C471] focus:outline-none dark:border-[#1A3125] dark:bg-[#111D17] dark:text-white';

function SectionTitle({ children, aside }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 dark:border-[#1A3125]">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">{children}</h3>
      {aside}
    </div>
  );
}

const Skeletons = ({ n }) => (
  <div className="space-y-2">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-200/60 dark:bg-[#1A3125]/60" />
    ))}
  </div>
);

export const TeamModal = ({ isOpen, onClose, team = null }) => {
  const isEditing = Boolean(team);
  // Without a company-wide team.manage grant the backend only accepts the user's own department
  const isDeptScoped = !useProjectAccess().teamsCompanyWide;
  const { data: profileRes } = useGetMyProfileQuery(undefined, { skip: !isOpen || !isDeptScoped });
  const userDeptId = profileRes?.data?.departmentId?._id || profileRes?.data?.departmentId || '';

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
    // leader and members must come from the team's department, so list nobody until one is chosen
    { skip: !isOpen || !departmentId }
  );
  const eligibleEmployees = useMemo(() => {
    if (!departmentId) return [];
    const arr = extractArray(empRes);
    return Array.isArray(arr) ? arr : [];
  }, [empRes, departmentId]);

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

  const required = <span className="text-rose-500">*</span>;

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]"
        open={isOpen}
        onClose={requestClose}
        busy={isSubmitting}
        icon={Users}
       
        title={isEditing ? 'Edit team' : 'New team'}
        subtitle={
          isEditing
            ? 'Update the team details and its leader.'
            : 'Name the team, pick a leader and choose its members.'
        }
        footer={
          <>
            <span className="me-auto text-xs text-slate-500 dark:text-slate-400">
              {selectedLeader ? `Leader: ${selectedLeader.name}` : 'No leader selected'}
              {!isEditing && ` · ${nonLeaderMemberIds.length} more member(s)`}
            </span>
            <button type="button" onClick={requestClose} disabled={isSubmitting} className={btn.quiet}>
              Cancel
            </button>
            <button type="submit" form="team-modal-form" disabled={isSubmitting || !isFormValid} className={btn.primary}>
              {isSubmitting && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
              {isEditing ? 'Save changes' : 'Create team'}
            </button>
          </>
        }
      >
        <form id="team-modal-form" onSubmit={handleSubmit} className="space-y-6">
          <section className="space-y-4">
            <SectionTitle aside={<span className="text-xs text-slate-500 dark:text-slate-400">Required fields marked *</span>}>
              Team details
            </SectionTitle>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field label={<>Team name {required}</>} htmlFor="team-name">
                  <input
                    id="team-name"
                    type="text"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g. Core Platform Engineering"
                    className={inputCls}
                    required
                  />
                </Field>
              </div>
              <Field label={<>Team code {required}</>} htmlFor="team-code">
                <input
                  id="team-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. TEAM-CORE"
                  disabled={isEditing}
                  className={`${inputCls} font-mono font-semibold uppercase disabled:opacity-60`}
                  required
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={<>Department {required}</>}
                htmlFor="team-department"
                hint={
                  isEditing
                    ? 'A team stays in the department it was created in.'
                    : isDeptScoped
                      ? userDeptId ? 'You can create teams in your own department only.' : 'Your employee profile has no department, so you cannot create a team.'
                      : 'The leader and members are picked from this department.'
                }
              >
                <Select
                  id="team-department"
                  aria-label="Department"
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setLeaderId('');
                    setSelectedMemberIds([]);
                    setIsLeaderPickerOpen(true);
                  }}
                  disabled={isEditing || (isDeptScoped && Boolean(userDeptId))}
                  className={`${inputCls} disabled:opacity-60`}
                  required
                >
                  <option value="">Select a department</option>
                  {departments.filter((d) => !isDeptScoped || isEditing || d._id === userDeptId).map((dept) => (
                    <option key={dept._id} value={dept._id}>
                      {dept.name} ({dept.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Description" htmlFor="team-description" optional>
                <input
                  id="team-description"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What the team is responsible for"
                  className={inputCls}
                />
              </Field>
            </div>
          </section>

          {isEmployeesError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-800/60 dark:bg-rose-950/30">
              <div className="flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Could not load employees of this department.</span>
              </div>
              <button type="button" onClick={refetchEmployees} className={btn.quiet}>
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          )}

          <section className="space-y-3">
            <SectionTitle
              aside={
                selectedLeader && !isLeaderPickerOpen && (
                  <button type="button" onClick={() => setIsLeaderPickerOpen(true)} className={btn.ghost}>
                    Change leader
                  </button>
                )
              }
            >
              <Crown className="h-4 w-4 text-amber-500" /> Team leader {required}
            </SectionTitle>

            {selectedLeader && (
              <EmployeeOptionCard
                emp={selectedLeader}
                selected
                isLeader
                rightSlot={
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" /> Selected
                  </span>
                }
              />
            )}

            {isLeaderPickerOpen && (
              <div className={pickerBox}>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={leaderSearch}
                    onChange={(e) => setLeaderSearch(e.target.value)}
                    placeholder="Search by name, employee ID, designation or department"
                    aria-label="Search leader"
                    className={pickerInput}
                  />
                </div>

                <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                  {isEmployeesLoading ? (
                    <Skeletons n={2} />
                  ) : filteredLeaderCandidates.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {departmentId
                        ? 'No active employee of this department matches your search.'
                        : 'Select a department first. The leader and members must belong to it.'}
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
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                isCurrentLeader
                                  ? 'border-[#00C471] bg-[#00C471] text-white'
                                  : 'border-slate-200 bg-white text-slate-700 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200'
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

          {!isEditing && (
            <section className="space-y-3">
              <SectionTitle aside={<span className="text-xs text-slate-500 dark:text-slate-400">The leader is added automatically</span>}>
                Members ({nonLeaderMemberIds.length} selected)
              </SectionTitle>

              {selectedMemberObjects.length > 0 && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-[#00C471]/30 dark:bg-[#00C471]/10">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Selected members ({selectedMemberObjects.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                            aria-label={`Remove ${emp.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className={pickerBox}>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search by name, employee ID, designation or department"
                      aria-label="Search members"
                      className={pickerInput}
                    />
                  </div>
                  <Select
                    value={memberRoleFilter}
                    onChange={(e) => setMemberRoleFilter(e.target.value)}
                    aria-label="Filter by role"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-[#00C471] focus:outline-none dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200"
                  >
                    <option value="">All roles</option>
                    {availableRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {isEmployeesLoading ? (
                    <Skeletons n={3} />
                  ) : filteredMemberCandidates.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {departmentId ? 'No employees match the current search or role filter.' : 'Select a department first.'}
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
                                className={`flex h-5 w-5 items-center justify-center rounded-md border transition-all ${
                                  isSelected
                                    ? 'border-[#00C471] bg-[#00C471] text-white'
                                    : 'border-slate-300 bg-white dark:border-[#1A3125] dark:bg-[#111D17]'
                                }`}
                              >
                                {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                              </div>
                            }
                          />
                        );
                      })}
                      {filteredMemberCandidates.length > visibleLimit && (
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((v) => v + 25)}
                          className="w-full cursor-pointer py-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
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
        </form>
      </Dialog>

      {/* A kit Dialog (not ConfirmDialog) so Escape closes only this layer, not the team form under it */}
      <Dialog
        open={isOpen && showUnsavedConfirm}
        onClose={() => setShowUnsavedConfirm(false)}
        icon={AlertCircle}
        width="max-w-md"
        title="Discard this team?"
        footer={
          <>
            <button type="button" onClick={() => setShowUnsavedConfirm(false)} className={btn.quiet}>
              Keep editing
            </button>
            <button
              type="button"
              onClick={() => {
                setShowUnsavedConfirm(false);
                onClose();
              }}
              className={btn.danger}
            >
              Discard
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700 dark:text-slate-200">
          You have unsaved team details and employee selections. Closing now will discard them.
        </p>
      </Dialog>
    </>
  );
};
