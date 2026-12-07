/**
 * @file MilestoneModal.jsx
 * @description Create / edit a project milestone on the kit Dialog: basics, owner, dates,
 * deliverables checklist and dependencies on other milestones of the same project.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { X, Flag, Calendar, Hash, Clock, Search, Check, Plus, Trash2, Loader2, RefreshCw, ListChecks } from 'lucide-react';
import { useCreateMilestoneMutation, useUpdateMilestoneMutation, useGetMilestonesQuery } from '../milestonesApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { extractArray, cn } from '../../../lib/utils.js';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { EmployeeOptionCard, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { toast } from 'sonner';
import { Select } from '../../../components/common/Select.jsx';

const toInputDate = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    return val.slice(0, 10);
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const getPlannedDurationLabel = (startStr, endStr) => {
  if (!startStr || !endStr) return null;
  const s = new Date(`${startStr}T00:00:00Z`);
  const e = new Date(`${endStr}T00:00:00Z`);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return null;
  const days = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  if (days < 7) return `${days} day${days === 1 ? '' : 's'}`;
  const weeks = Math.floor(days / 7);
  const rem = days % 7;
  return rem ? `${days} days (${weeks}w ${rem}d)` : `${days} days (${weeks}w)`;
};

const sectionHead = 'flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#1A3125]';
const sectionTitle = 'flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white';
const linkBtn = 'text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer';
const emptyBox = 'rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400';
const errorBox = 'flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300';

const STATUS_OPTIONS = [
  ['pending', 'Pending'],
  ['in_progress', 'In progress'],
  ['achieved', 'Achieved'],
  ['missed', 'Missed']
];

export const MilestoneModal = ({ isOpen, onClose, projectId, milestone = null }) => {
  const isEditing = Boolean(milestone);

  const [createMilestone, { isLoading: isCreating }] = useCreateMilestoneMutation();
  const [updateMilestone, { isLoading: isUpdating }] = useUpdateMilestoneMutation();
  const isSubmitting = isCreating || isUpdating;

  const {
    data: employeesRes,
    isLoading: isEmployeesLoading,
    isError: isEmployeesError,
    refetch: refetchEmployees
  } = useGetEmployeesQuery({ status: 'Active', limit: 200 }, { skip: !isOpen });

  const { data: projectMilestonesRes } = useGetMilestonesQuery(projectId, {
    skip: !isOpen || !projectId
  });

  const employees = useMemo(() => extractArray(employeesRes), [employeesRes]);
  const otherMilestones = useMemo(() => {
    const all = extractArray(projectMilestonesRes);
    return all.filter((m) => !milestone || m._id !== milestone._id);
  }, [projectMilestonesRes, milestone]);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('pending');
  const [order, setOrder] = useState(0);
  const [deliverables, setDeliverables] = useState([]);
  const [newDeliverableTitle, setNewDeliverableTitle] = useState('');
  const [selectedDependencies, setSelectedDependencies] = useState([]);

  const [ownerSearch, setOwnerSearch] = useState('');
  const [isOwnerPickerOpen, setIsOwnerPickerOpen] = useState(true);
  const [errors, setErrors] = useState({});
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setIsDirty(false);
    setOwnerSearch('');
    setNewDeliverableTitle('');

    if (milestone) {
      setName(milestone.name || '');
      setCode(milestone.code || '');
      setDescription(milestone.description || '');
      setOwnerId(milestone.ownerId?._id || milestone.ownerId || '');
      setStartDate(toInputDate(milestone.startDate));
      setDueDate(toInputDate(milestone.dueDate));
      setPriority(milestone.priority || 'medium');
      setStatus(milestone.status || 'pending');
      setOrder(milestone.order || 0);
      setDeliverables(
        (milestone.deliverables || []).map((d) => ({
          title: d.title || '',
          isCompleted: Boolean(d.isCompleted)
        }))
      );
      setSelectedDependencies((milestone.dependencies || []).map((dep) => dep?._id || dep));
      setIsOwnerPickerOpen(!milestone.ownerId);
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const thirtyDays = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      setName('');
      setCode('');
      setDescription('');
      setOwnerId('');
      setStartDate(today);
      setDueDate(thirtyDays);
      setPriority('medium');
      setStatus('pending');
      setOrder(0);
      setDeliverables([]);
      setSelectedDependencies([]);
      setIsOwnerPickerOpen(true);
    }
  }, [isOpen, milestone]);

  const handleRequestClose = () => {
    // The discard confirm handles its own Escape; ignore the dialog's copy of it
    if (isSubmitting || isDiscardOpen) return;
    if (isDirty) {
      setIsDiscardOpen(true);
      return;
    }
    onClose();
  };

  const selectedOwnerEmp = useMemo(
    () => employees.find((e) => e._id === ownerId) || (milestone?.ownerId?._id === ownerId ? milestone.ownerId : null),
    [employees, ownerId, milestone]
  );

  const filteredEmployees = useMemo(() => employees.filter((emp) => matchesEmployeeQuery(emp, ownerSearch)), [employees, ownerSearch]);

  const durationLabel = getPlannedDurationLabel(startDate, dueDate);

  const handleSelectOwner = (emp) => {
    setOwnerId(emp._id);
    setIsOwnerPickerOpen(false);
    setIsDirty(true);
    setErrors((prev) => ({ ...prev, ownerId: undefined }));
  };

  const handleAddDeliverable = () => {
    const trimmed = newDeliverableTitle.trim();
    if (!trimmed) return;
    setDeliverables((prev) => [...prev, { title: trimmed, isCompleted: false }]);
    setNewDeliverableTitle('');
    setIsDirty(true);
  };

  const handleRemoveDeliverable = (idx) => {
    setDeliverables((prev) => prev.filter((_, i) => i !== idx));
    setIsDirty(true);
  };

  const handleToggleDeliverableStatus = (idx) => {
    setDeliverables((prev) => prev.map((d, i) => (i === idx ? { ...d, isCompleted: !d.isCompleted } : d)));
    setIsDirty(true);
  };

  const handleToggleDependency = (depId) => {
    setIsDirty(true);
    setSelectedDependencies((prev) => (prev.includes(depId) ? prev.filter((id) => id !== depId) : [...prev, depId]));
  };

  const validateDates = (startStr, dueStr) => {
    if (startStr && dueStr && dueStr < startStr) {
      setErrors((prev) => ({ ...prev, dueDate: 'Target due date cannot be earlier than start date' }));
      return false;
    }
    setErrors((prev) => ({ ...prev, dueDate: undefined }));
    return true;
  };

  const validateForm = () => {
    const nextErrors = {};
    if (!name.trim() || name.trim().length < 2) {
      nextErrors.name = 'Milestone name must be at least 2 characters';
    }
    if (!dueDate) {
      nextErrors.dueDate = 'Target due date is required';
    }
    if (startDate && dueDate && dueDate < startDate) {
      nextErrors.dueDate = 'Target due date cannot be earlier than start date';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!validateForm()) {
      toast.error('Please fix the highlighted validation errors');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      ownerId: ownerId || null,
      startDate: startDate || null,
      dueDate,
      priority,
      status,
      order: Number(order) || 0,
      deliverables,
      dependencies: selectedDependencies
    };

    if (code.trim()) {
      payload.code = code.trim().toUpperCase();
    }

    try {
      if (isEditing) {
        await updateMilestone({ id: milestone._id, ...payload }).unwrap();
        toast.success(`Milestone "${payload.name}" updated successfully`);
      } else {
        await createMilestone({ projectId, ...payload }).unwrap();
        toast.success(`Milestone "${payload.name}" created successfully`);
      }
      setIsDirty(false);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save milestone');
    }
  };

  const dirty = (setter) => (e) => {
    setter(e.target.value);
    setIsDirty(true);
  };

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]"
        open={isOpen}
        onClose={handleRequestClose}
        busy={isSubmitting}
       
        icon={Flag}
        title={isEditing ? 'Edit milestone' : 'New milestone'}
        subtitle={isEditing ? milestone.code || milestone.name : 'A delivery checkpoint with a target date and deliverables'}
        footer={
          <>
            <span className="me-auto hidden truncate text-xs text-slate-500 sm:inline dark:text-slate-400">
              {selectedOwnerEmp ? `Lead: ${selectedOwnerEmp.name}` : 'No owner'} · {deliverables.length} deliverable{deliverables.length === 1 ? '' : 's'}
            </span>
            <button type="button" onClick={handleRequestClose} disabled={isSubmitting} className={btn.quiet}>
              Cancel
            </button>
            <button type="submit" form="milestone-form" disabled={isSubmitting} className={btn.primary}>
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEditing ? 'Save changes' : 'Create milestone'}
            </button>
          </>
        }
      >
        <form id="milestone-form" onSubmit={handleSubmit} className="space-y-7">
          {/* Basics */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>Basics</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="ms-name" error={errors.name}>
                <input
                  id="ms-name"
                  type="text"
                  placeholder="e.g. Core authentication and roles"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setIsDirty(true);
                    if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                  }}
                  className={inputCls}
                />
              </Field>
              <Field label="Code" optional={!isEditing} htmlFor="ms-code" hint={isEditing ? undefined : 'Generated if left empty'}>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="ms-code"
                    type="text"
                    placeholder={isEditing ? 'MS-001' : 'Auto (e.g. MS-001)'}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setIsDirty(true);
                    }}
                    className={`${inputCls} pl-9 font-mono uppercase`}
                  />
                </div>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Status" htmlFor="ms-status">
                <Select id="ms-status" value={status} onChange={dirty(setStatus)} className={inputCls}>
                  {STATUS_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority" htmlFor="ms-priority">
                <Select id="ms-priority" value={priority} onChange={dirty(setPriority)} className={inputCls}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </Field>
              <Field label="Order" htmlFor="ms-order" hint="Position in the delivery sequence">
                <input id="ms-order" type="number" min="0" value={order} onChange={dirty(setOrder)} className={`${inputCls} tabular-nums`} />
              </Field>
            </div>
            <Field label="Description" optional htmlFor="ms-desc">
              <textarea
                id="ms-desc"
                rows={2}
                placeholder="Objectives, acceptance criteria and expected impact"
                value={description}
                onChange={dirty(setDescription)}
                className={textareaCls}
              />
            </Field>
          </section>

          {/* Owner */}
          <section className="space-y-3">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                Owner <span className="text-xs font-normal text-slate-400">(optional)</span>
              </h3>
              {selectedOwnerEmp && !isOwnerPickerOpen && (
                <button type="button" onClick={() => setIsOwnerPickerOpen(true)} className={linkBtn}>
                  Change owner
                </button>
              )}
            </div>

            {selectedOwnerEmp && (
              <EmployeeOptionCard
                emp={selectedOwnerEmp}
                selected
                isLeader
                leaderLabel="Milestone lead"
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      setOwnerId('');
                      setIsDirty(true);
                    }}
                    aria-label="Remove owner"
                    className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                }
              />
            )}

            {isOwnerPickerOpen && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    aria-label="Search owner"
                    placeholder="Search by name, employee ID, designation or department"
                    value={ownerSearch}
                    onChange={(e) => setOwnerSearch(e.target.value)}
                    className={`${inputCls} pl-9`}
                  />
                </div>

                {isEmployeesLoading ? (
                  <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">Loading employees…</div>
                ) : isEmployeesError ? (
                  <div className={errorBox}>
                    <span>Could not load employees.</span>
                    <button type="button" onClick={refetchEmployees} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer">
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  </div>
                ) : filteredEmployees.length === 0 ? (
                  <div className={emptyBox}>No matching employees.</div>
                ) : (
                  <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                    {filteredEmployees.slice(0, 20).map((emp) => {
                      const isSelected = emp._id === ownerId;
                      return (
                        <EmployeeOptionCard
                          key={emp._id}
                          emp={emp}
                          selected={isSelected}
                          onClick={() => handleSelectOwner(emp)}
                          rightSlot={
                            <span
                              className={cn(
                                'rounded-md px-2.5 py-1 text-[11px] font-semibold',
                                isSelected ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'
                              )}
                            >
                              {isSelected ? 'Selected' : 'Assign'}
                            </span>
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Schedule */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Calendar className="h-4 w-4 text-slate-400" /> Schedule
              </h3>
              {durationLabel && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3" /> {durationLabel}
                </span>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date" htmlFor="ms-start">
                <input
                  id="ms-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartDate(val);
                    setIsDirty(true);
                    validateDates(val, dueDate);
                  }}
                  className={inputCls}
                />
              </Field>
              <Field label="Target due date" htmlFor="ms-due" error={errors.dueDate}>
                <input
                  id="ms-due"
                  type="date"
                  min={startDate || undefined}
                  value={dueDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDueDate(val);
                    setIsDirty(true);
                    validateDates(startDate, val);
                  }}
                  className={inputCls}
                />
              </Field>
            </div>
          </section>

          {/* Deliverables */}
          <section className="space-y-3">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <ListChecks className="h-4 w-4 text-slate-400" /> Deliverables
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">{deliverables.length}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="New deliverable"
                placeholder="e.g. Requirements signed off"
                value={newDeliverableTitle}
                onChange={(e) => setNewDeliverableTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDeliverable();
                  }
                }}
                className={inputCls}
              />
              <button type="button" onClick={handleAddDeliverable} disabled={!newDeliverableTitle.trim()} className={cn(btn.primary, 'h-10')}>
                <Plus className="h-4 w-4" /> Add
              </button>
            </div>

            {deliverables.length > 0 && (
              <ul className="space-y-1.5">
                {deliverables.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-[#1A3125] dark:bg-[#0A110D]"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.isCompleted}
                        onChange={() => handleToggleDeliverableStatus(idx)}
                        className="h-4 w-4 rounded accent-[#00C471]"
                      />
                      <span className={cn('truncate', item.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200')}>{item.title}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveDeliverable(idx)}
                      aria-label={`Remove ${item.title}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Dependencies */}
          {otherMilestones.length > 0 && (
            <section className="space-y-3">
              <div className={sectionHead}>
                <h3 className={sectionTitle}>
                  Depends on <span className="text-xs font-normal text-slate-400">(optional)</span>
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Milestones that must be achieved before this one can be delivered.</p>
              <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {otherMilestones.map((m) => {
                  const isSelected = selectedDependencies.includes(m._id);
                  return (
                    <button
                      key={m._id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleToggleDependency(m._id)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
                        isSelected
                          ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#1A3125] dark:bg-[#0A110D] dark:hover:border-[#24402F]'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{m.name}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {m.code} · {STATUS_OPTIONS.find(([v]) => v === m.status)?.[1] || m.status}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                          isSelected ? 'border-[#00C471] bg-[#00C471] text-white' : 'border-slate-300 dark:border-slate-600'
                        )}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </form>
      </Dialog>

      <ConfirmDialog
        isOpen={isDiscardOpen}
        onClose={() => setIsDiscardOpen(false)}
        onConfirm={() => {
          setIsDiscardOpen(false);
          setIsDirty(false);
          onClose();
        }}
        title="Discard milestone changes?"
        message="Your unsaved changes to this milestone, including deliverables and dates, will be lost."
        confirmText="Discard"
        cancelText="Keep editing"
        isDestructive
      />
    </>
  );
};
