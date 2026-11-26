/**
 * @file MilestoneModal.jsx
 * @description Enterprise Create / Edit Milestone Modal matching DESIGN.md & docs/UI-REFERENCE.md.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Plan 42-17)
 * - Features: Sectional grouping, Rich Employee Option Card for Owner, Start/Due Date validation,
 *   Planned Duration pill, Deliverables checklist builder, and Milestone Dependencies.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Flag,
  Calendar,
  Hash,
  Clock,
  Search,
  Check,
  AlertCircle,
  Plus,
  Trash2,
  Loader2,
  RefreshCw,
  ListChecks
} from 'lucide-react';
import {
  useCreateMilestoneMutation,
  useUpdateMilestoneMutation,
  useGetMilestonesQuery
} from '../milestonesApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { EmployeeOptionCard, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { toast } from 'sonner';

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

const inputCls =
  'w-full px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#0A110D] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition disabled:opacity-60';

export const MilestoneModal = ({
  isOpen,
  onClose,
  projectId,
  milestone = null
}) => {
  const isEditing = Boolean(milestone);

  const [createMilestone, { isLoading: isCreating }] = useCreateMilestoneMutation();
  const [updateMilestone, { isLoading: isUpdating }] = useUpdateMilestoneMutation();
  const isSubmitting = isCreating || isUpdating;

  // Fetch employees for owner selection
  const {
    data: employeesRes,
    isLoading: isEmployeesLoading,
    isError: isEmployeesError,
    refetch: refetchEmployees
  } = useGetEmployeesQuery({ status: 'Active', limit: 200 }, { skip: !isOpen });

  // Fetch project milestones for dependency selection
  const { data: projectMilestonesRes } = useGetMilestonesQuery(projectId, {
    skip: !isOpen || !projectId
  });

  const employees = useMemo(() => extractArray(employeesRes), [employeesRes]);
  const otherMilestones = useMemo(() => {
    const all = extractArray(projectMilestonesRes);
    return all.filter((m) => !milestone || m._id !== milestone._id);
  }, [projectMilestonesRes, milestone]);

  // Form State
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

  // Picker & UI States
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
      setSelectedDependencies(
        (milestone.dependencies || []).map((dep) => dep?._id || dep)
      );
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
    if (isSubmitting) return;
    if (isDirty) {
      setIsDiscardOpen(true);
      return;
    }
    onClose();
  };

  useModalDismiss(isOpen && !isDiscardOpen, handleRequestClose);

  const selectedOwnerEmp = useMemo(
    () => employees.find((e) => e._id === ownerId) || (milestone?.ownerId?._id === ownerId ? milestone.ownerId : null),
    [employees, ownerId, milestone]
  );

  const filteredEmployees = useMemo(
    () => employees.filter((emp) => matchesEmployeeQuery(emp, ownerSearch)),
    [employees, ownerSearch]
  );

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
    setDeliverables((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, isCompleted: !d.isCompleted } : d))
    );
    setIsDirty(true);
  };

  const handleToggleDependency = (depId) => {
    setIsDirty(true);
    setSelectedDependencies((prev) =>
      prev.includes(depId) ? prev.filter((id) => id !== depId) : [...prev, depId]
    );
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
    e.preventDefault();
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

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-in fade-in duration-200">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="milestone-modal-title"
          className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#111D17] border border-[#EAECF0] dark:border-[#1A3125] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        >
          {/* Sticky Header */}
          <div className="flex items-center justify-between border-b border-[#EAECF0] dark:border-[#1A3125] px-6 py-4 bg-white dark:bg-[#111D17] shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00C471]/15 text-[#00C471]">
                <Flag className="h-5 w-5" />
              </div>
              <div>
                <h2 id="milestone-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                  {isEditing ? 'Edit Milestone' : 'Create New Milestone'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEditing
                    ? 'Update delivery targets, deliverables, owner, and milestone dependencies'
                    : 'Establish a critical project delivery checkpoint, target timeline, and deliverables'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close dialog"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* SECTION 1: BASIC INFORMATION */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  1. Basic Milestone Information
                </h3>
                <span className="text-[11px] text-slate-400">Required fields marked *</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Milestone Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Core Authentication & RBAC Engine"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setIsDirty(true);
                      if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                    }}
                    className={inputCls}
                  />
                  {errors.name && <p className="text-xs text-rose-500 mt-1">{errors.name}</p>}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between mb-1.5">
                    <span>Milestone Code {!isEditing && <span className="font-normal text-slate-400">(Auto if blank)</span>}</span>
                  </label>
                  <div className="relative">
                    <Hash className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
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
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="achieved">Achieved</option>
                    <option value="missed">Missed / Overdue</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => {
                      setPriority(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Delivery Sequence Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={order}
                    onChange={(e) => {
                      setOrder(e.target.value);
                      setIsDirty(true);
                    }}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Milestone Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Key phase objectives, delivery criteria, and measurable impact..."
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setIsDirty(true);
                  }}
                  className={inputCls}
                />
              </div>
            </section>

            {/* SECTION 2: RESPONSIBLE OWNER */}
            <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  2. Milestone Owner / Lead <span className="font-normal text-slate-400">(Optional)</span>
                </h3>
                {selectedOwnerEmp && !isOwnerPickerOpen && (
                  <button
                    type="button"
                    onClick={() => setIsOwnerPickerOpen(true)}
                    className="text-xs font-semibold text-[#00C471] hover:underline"
                  >
                    Change Owner
                  </button>
                )}
              </div>

              {selectedOwnerEmp && (
                <EmployeeOptionCard
                  emp={selectedOwnerEmp}
                  selected
                  isLeader
                  leaderLabel="Milestone Lead"
                  rightSlot={
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3.5 h-3.5" /> Assigned
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerId('');
                          setIsDirty(true);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  }
                />
              )}

              {isOwnerPickerOpen && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Search owner by name, EMP-ID, designation, or department..."
                      value={ownerSearch}
                      onChange={(e) => setOwnerSearch(e.target.value)}
                      className={`${inputCls} pl-9`}
                    />
                  </div>

                  {isEmployeesLoading ? (
                    <div className="py-4 text-center text-xs text-slate-500">Loading employees...</div>
                  ) : isEmployeesError ? (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-xs text-rose-600">
                      <span>Failed to load staff list.</span>
                      <button type="button" onClick={refetchEmployees} className="underline font-semibold">
                        Retry
                      </button>
                    </div>
                  ) : filteredEmployees.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      No matching employees found.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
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
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                                  isSelected
                                    ? 'bg-[#00C471] text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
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

            {/* SECTION 3: TIMELINE & DATES */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  3. Timeline & Target Dates
                </h3>
                {durationLabel && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
                    <Clock className="w-3 h-3" /> Duration: {durationLabel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Start Date
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStartDate(val);
                        setIsDirty(true);
                        validateDates(val, dueDate);
                      }}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Target Due Date <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      min={startDate || undefined}
                      value={dueDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDueDate(val);
                        setIsDirty(true);
                        validateDates(startDate, val);
                        if (errors.dueDate) setErrors((p) => ({ ...p, dueDate: undefined }));
                      }}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  {errors.dueDate && <p className="text-xs text-rose-500 mt-1">{errors.dueDate}</p>}
                </div>
              </div>
            </section>

            {/* SECTION 4: DELIVERABLES CHECKLIST */}
            <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ListChecks className="w-3.5 h-3.5 text-[#00C471]" /> 4. Deliverables & Key Outputs ({deliverables.length})
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="e.g. SRS signed off, Architecture diagram approved, Swagger API published..."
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
                <button
                  type="button"
                  onClick={handleAddDeliverable}
                  className="px-3.5 py-2.5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold shrink-0 transition"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {deliverables.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {deliverables.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={item.isCompleted}
                          onChange={() => handleToggleDeliverableStatus(idx)}
                          className="rounded text-[#00C471] focus:ring-emerald-500 w-4 h-4"
                        />
                        <span className={`truncate ${item.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                          {item.title}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveDeliverable(idx)}
                        className="p-1 text-slate-400 hover:text-rose-500 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* SECTION 5: MILESTONE DEPENDENCIES */}
            {otherMilestones.length > 0 && (
              <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  5. Milestone Dependencies <span className="font-normal text-slate-400">(Prior Milestones)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Select preceding milestones that must be achieved before this milestone is delivered.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {otherMilestones.map((m) => {
                    const isSelected = selectedDependencies.includes(m._id);
                    return (
                      <button
                        key={m._id}
                        type="button"
                        onClick={() => handleToggleDependency(m._id)}
                        className={`text-left p-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400'
                            : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {m.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {m.code} · {m.status}
                          </p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#00C471] border-[#00C471] text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Sticky Footer */}
            <div className="sticky bottom-0 flex items-center justify-between gap-3 pt-4 pb-1 border-t border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {selectedOwnerEmp ? `Lead: ${selectedOwnerEmp.name}` : 'Unassigned'} · {deliverables.length} deliverable(s)
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRequestClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#00C471] hover:bg-[#049856] text-white shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isEditing ? 'Update Milestone' : 'Create Milestone'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={isDiscardOpen}
        onClose={() => setIsDiscardOpen(false)}
        onConfirm={() => {
          setIsDiscardOpen(false);
          setIsDirty(false);
          onClose();
        }}
        title="Discard Unsaved Milestone Changes?"
        message="You have unsaved milestone configurations. Discarding will lose entered deliverables and dates."
        confirmText="Discard Changes"
        cancelText="Keep Editing"
        isDestructive
      />
    </>
  );
};
