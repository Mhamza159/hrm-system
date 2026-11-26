/**
 * @file TaskModal.jsx
 * @description Enterprise Create/Edit Task & Checklist Modal with Rich Assignee Selection,
 * Timeline Validation, Subtask Checklist Builder, Dependencies, and Recurring Configuration.
 * 
 * SPECIFICATION & THEME:
 * - Module: M22 Project & Team Management (Phase 42 · Plan 42-18)
 * - Design System: ELVARA Emerald (100% Light & Dark Mode Compatible, Centered z-[100])
 * - Reuses shared EmployeeOptionCard, ConfirmDialog, TaskDependencySelector, RecurringTaskConfig.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  CheckSquare,
  Hash,
  Calendar,
  Clock,
  Users,
  AlertCircle,
  Plus,
  Trash2,
  ShieldCheck,
  Building2,
  Flag,
  Search,
  Check,
  ChevronDown,
  Sparkles,
  Layers
} from 'lucide-react';
import { useCreateTaskMutation, useUpdateTaskMutation, useGetTasksQuery } from '../tasksApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { TaskDependencySelector } from './TaskDependencySelector.jsx';
import { RecurringTaskConfig } from './RecurringTaskConfig.jsx';
import { useGetTemplatesQuery } from '../templatesApi.js';
import { EmployeeOptionCard, getEmployeeRoleName, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';
import { toast } from 'sonner';

export const TaskModal = ({ isOpen, onClose, task = null, initialProjectId = '' }) => {
  const isEditing = Boolean(task);

  const [createTask, { isLoading: isCreating }] = useCreateTaskMutation();
  const [updateTask, { isLoading: isUpdating }] = useUpdateTaskMutation();
  const isSubmitting = isCreating || isUpdating;

  // Data fetching
  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 }, { skip: !isOpen });
  const { data: employeesRes } = useGetEmployeesQuery({ status: 'Active', limit: 200 }, { skip: !isOpen });

  const projects = useMemo(() => {
    return extractArray(projectsRes).filter((p) => p.status !== 'archived');
  }, [projectsRes]);

  const employees = useMemo(() => {
    return extractArray(employeesRes);
  }, [employeesRes]);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    taskCode: '',
    description: '',
    projectId: '',
    milestoneId: '',
    dependencies: [],
    isRecurring: false,
    recurrence: { frequency: 'weekly', interval: 1, endDate: null },
    assigneeIds: [],
    priority: 'medium',
    status: 'todo',
    startDate: '',
    dueDate: '',
    estimatedHours: '8',
    requiresApproval: false,
    subtasks: []
  });

  // Assignee picker states
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [assigneeRoleFilter, setAssigneeRoleFilter] = useState('');
  const [visibleAssigneeLimit, setVisibleAssigneeLimit] = useState(25);

  // Subtasks & Unsaved guards
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  // Project Milestones
  const { data: milestonesRes } = useGetMilestonesQuery(formData.projectId, {
    skip: !formData.projectId || !isOpen
  });
  const milestones = useMemo(() => extractArray(milestonesRes), [milestonesRes]);

  // Project Tasks (for dependency cycle checking)
  const { data: projectTasksRes } = useGetTasksQuery(
    { projectId: formData.projectId, limit: 100 },
    { skip: !formData.projectId || !isOpen }
  );
  const projectTasks = useMemo(() => extractArray(projectTasksRes), [projectTasksRes]);

  // Task Templates
  const { data: taskTemplatesRes } = useGetTemplatesQuery({ type: 'task' }, { skip: !isOpen });
  const taskTemplates = useMemo(() => extractArray(taskTemplatesRes), [taskTemplatesRes]);

  // Form Hydration
  useEffect(() => {
    if (!isOpen) return;

    if (task) {
      setFormData({
        title: task.title || '',
        taskCode: task.taskCode || '',
        description: task.description || '',
        projectId: task.projectId?._id || task.projectId || '',
        milestoneId: task.milestoneId?._id || task.milestoneId || '',
        dependencies: (task.dependencies || []).map((d) => ({
          taskId: d.taskId?._id || d.taskId || d,
          type: d.type || 'FS'
        })),
        isRecurring: Boolean(task.isRecurring),
        recurrence: task.recurrence || { frequency: 'weekly', interval: 1, endDate: null },
        assigneeIds: (task.assigneeIds || []).map((a) => a?._id || a),
        priority: task.priority || 'medium',
        status: task.status || 'todo',
        startDate: task.startDate ? new Date(task.startDate).toISOString().split('T')[0] : '',
        dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : '',
        estimatedHours: task.estimatedHours !== undefined ? task.estimatedHours.toString() : '0',
        requiresApproval: Boolean(task.requiresApproval),
        subtasks: (task.subtasks || []).map((s) => ({
          _id: s._id,
          title: s.title,
          isCompleted: Boolean(s.isCompleted),
          dueDate: s.dueDate ? new Date(s.dueDate).toISOString().split('T')[0] : ''
        }))
      });
    } else {
      const defaultProject = initialProjectId || projects[0]?._id || '';
      setFormData({
        title: '',
        taskCode: '',
        description: '',
        projectId: defaultProject,
        milestoneId: '',
        dependencies: [],
        isRecurring: false,
        recurrence: { frequency: 'weekly', interval: 1, endDate: null },
        assigneeIds: [],
        priority: 'medium',
        status: 'todo',
        startDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        estimatedHours: '8',
        requiresApproval: false,
        subtasks: []
      });
    }

    setAssigneeSearch('');
    setAssigneeRoleFilter('');
    setVisibleAssigneeLimit(25);
    setNewSubtaskTitle('');
    setShowUnsavedConfirm(false);
  }, [task, isOpen, projects, initialProjectId]);

  // Selected project details
  const selectedProject = useMemo(() => {
    return projects.find((p) => p._id === formData.projectId) || null;
  }, [projects, formData.projectId]);

  // Selected assignees objects
  const selectedAssigneeObjects = useMemo(() => {
    return formData.assigneeIds
      .map((id) => employees.find((e) => e._id === id))
      .filter(Boolean);
  }, [formData.assigneeIds, employees]);

  // Available roles for filter
  const availableRoles = useMemo(() => {
    const roles = new Set(employees.map((e) => getEmployeeRoleName(e)));
    return Array.from(roles);
  }, [employees]);

  // Filtered employees for assignees list
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (!matchesEmployeeQuery(emp, assigneeSearch)) return false;
      if (assigneeRoleFilter && getEmployeeRoleName(emp) !== assigneeRoleFilter) return false;
      return true;
    });
  }, [employees, assigneeSearch, assigneeRoleFilter]);

  // Date range & duration computation
  const durationDays = useMemo(() => {
    if (!formData.startDate || !formData.dueDate) return null;
    const start = new Date(formData.startDate);
    const due = new Date(formData.dueDate);
    const diffTime = due.getTime() - start.getTime();
    const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
    return diffDays;
  }, [formData.startDate, formData.dueDate]);

  const isDateRangeInvalid = useMemo(() => {
    if (!formData.startDate || !formData.dueDate) return false;
    return new Date(formData.dueDate) < new Date(formData.startDate);
  }, [formData.startDate, formData.dueDate]);

  // Unsaved changes check
  const isDirty = useMemo(() => {
    if (isEditing) return false;
    return Boolean(
      formData.title.trim() ||
      formData.description.trim() ||
      formData.assigneeIds.length > 0 ||
      formData.subtasks.length > 0
    );
  }, [isEditing, formData]);

  const requestClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setShowUnsavedConfirm(true);
    } else {
      onClose();
    }
  };

  useModalDismiss(isOpen && !showUnsavedConfirm, requestClose);

  if (!isOpen) return null;

  // Handlers
  const handleToggleAssignee = (empId) => {
    setFormData((prev) => {
      const exists = prev.assigneeIds.includes(empId);
      return {
        ...prev,
        assigneeIds: exists ? prev.assigneeIds.filter((id) => id !== empId) : [...prev.assigneeIds, empId]
      };
    });
  };

  const handleRemoveAssignee = (empId) => {
    setFormData((prev) => ({
      ...prev,
      assigneeIds: prev.assigneeIds.filter((id) => id !== empId)
    }));
  };

  const handleAddSubtask = () => {
    if (!newSubtaskTitle.trim()) return;
    setFormData((prev) => ({
      ...prev,
      subtasks: [
        ...prev.subtasks,
        {
          title: newSubtaskTitle.trim(),
          isCompleted: false,
          dueDate: prev.dueDate || ''
        }
      ]
    }));
    setNewSubtaskTitle('');
  };

  const handleRemoveSubtask = (index) => {
    setFormData((prev) => ({
      ...prev,
      subtasks: prev.subtasks.filter((_, i) => i !== index)
    }));
  };

  const handleApplyTaskTemplate = (tplId) => {
    if (!tplId) return;
    const tpl = taskTemplates.find((t) => t._id === tplId);
    if (!tpl) return;
    const items = tpl.taskData?.checklist || (tpl.taskData?.subtasks || []).map((s) => s.title) || [];
    if (items.length === 0) return;
    const newItems = items.map((title) => ({
      title,
      isCompleted: false,
      dueDate: formData.dueDate || ''
    }));
    setFormData((prev) => ({
      ...prev,
      subtasks: [...prev.subtasks, ...newItems]
    }));
    toast.success(`Applied ${items.length} checklist items from "${tpl.name}"`);
  };

  const isFormValid = Boolean(
    formData.title.trim().length >= 2 &&
    formData.projectId &&
    !isDateRangeInvalid
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isFormValid) {
      if (isDateRangeInvalid) {
        toast.error('Due Date cannot be earlier than Start Date');
      } else {
        toast.error('Please enter a valid Task Title and select a Target Project');
      }
      return;
    }

    const payload = {
      title: formData.title.trim(),
      description: formData.description.trim(),
      projectId: formData.projectId,
      assigneeIds: formData.assigneeIds,
      priority: formData.priority,
      status: formData.status,
      startDate: formData.startDate ? new Date(formData.startDate).toISOString() : null,
      dueDate: formData.dueDate ? new Date(formData.dueDate).toISOString() : null,
      estimatedHours: Number(formData.estimatedHours || 0),
      requiresApproval: formData.requiresApproval,
      milestoneId: formData.milestoneId || null,
      dependencies: formData.dependencies,
      isRecurring: formData.isRecurring,
      recurrence: formData.isRecurring ? formData.recurrence : undefined,
      subtasks: formData.subtasks.map((s) => ({
        ...(s._id ? { _id: s._id } : {}),
        title: s.title,
        isCompleted: s.isCompleted,
        dueDate: s.dueDate ? new Date(s.dueDate).toISOString() : null
      }))
    };

    if (formData.taskCode && formData.taskCode.trim()) {
      payload.taskCode = formData.taskCode.trim().toUpperCase();
    }

    try {
      if (task) {
        await updateTask({ id: task._id, ...payload }).unwrap();
        toast.success(`Task "${payload.title}" updated successfully`);
      } else {
        await createTask(payload).unwrap();
        toast.success(`Task "${payload.title}" created successfully`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save task');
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
          className="relative w-full max-w-4xl max-h-[calc(100vh-2rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        >
          {/* Pinned Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <CheckSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  {isEditing ? 'Edit Task & Checklist' : 'Create Project Task'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEditing
                    ? 'Update work item specifications, assignees, deadlines, and granular checklists'
                    : 'Establish new actionable work items, link milestones, assign staff, and define acceptance criteria'}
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

              {/* SECTION 1 — PROJECT & BASIC TASK INFORMATION */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    1. Project & Basic Information
                  </h3>
                  <span className="text-[11px] text-slate-400">Required fields marked *</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Target Project */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Target Project <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={formData.projectId}
                      onChange={(e) => setFormData({ ...formData, projectId: e.target.value, milestoneId: '' })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    >
                      <option value="">Select Project</option>
                      {projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name} ({p.code || 'NO-CODE'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Target Milestone */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                      <span>Milestone Roadmap</span>
                      <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                    </label>
                    <select
                      value={formData.milestoneId}
                      onChange={(e) => setFormData({ ...formData, milestoneId: e.target.value })}
                      disabled={!formData.projectId}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 disabled:opacity-60 transition-all"
                    >
                      <option value="">None (Standalone Task)</option>
                      {milestones.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.code || 'MS'} — {m.name} ({m.progress || 0}%)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Task Code */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                      <span>Task Code</span>
                      <span className="text-[10px] text-slate-400 font-normal">Auto if empty</span>
                    </label>
                    <div className="relative">
                      <Hash className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        value={formData.taskCode}
                        onChange={(e) => setFormData({ ...formData, taskCode: e.target.value.toUpperCase() })}
                        placeholder={selectedProject ? `${selectedProject.code}-T01` : 'Auto-generated'}
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Task Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="e.g. Architect PostgreSQL migration schema and foreign key constraints"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Task Description & Acceptance Criteria
                  </label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Outline specific technical deliverables, testing scenarios, or implementation requirements..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none"
                  />
                </div>

                {/* Priority, Status, Estimated Hours */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Priority */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Priority Level
                    </label>
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    >
                      <option value="low">🟢 Low Priority</option>
                      <option value="medium">🔵 Medium Priority</option>
                      <option value="high">🟠 High Priority</option>
                      <option value="urgent">🔴 Urgent / Critical</option>
                    </select>
                  </div>

                  {/* Status */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Initial Status
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all capitalize"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="in_review">In Review</option>
                      <option value="completed">Completed</option>
                      <option value="blocked">Blocked</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  {/* Estimated Hours */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Estimated Hours (Budget)
                    </label>
                    <div className="relative">
                      <Clock className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="number"
                        min="0"
                        max="1000"
                        step="0.5"
                        value={formData.estimatedHours}
                        onChange={(e) => setFormData({ ...formData, estimatedHours: e.target.value })}
                        placeholder="8"
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* SECTION 2 — MULTI-ASSIGNEE SELECTION */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-500" />
                    2. Employee Assignment ({formData.assigneeIds.length} Selected)
                  </h3>
                  <span className="text-[11px] text-slate-400">Multiple assignees permitted</span>
                </div>

                {/* Selected Assignees Summary Chips */}
                {selectedAssigneeObjects.length > 0 && (
                  <div className="p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
                    <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 block">
                      Assigned Squad Members:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {selectedAssigneeObjects.map((emp) => (
                        <div
                          key={emp._id}
                          className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/60 text-xs shadow-xs"
                        >
                          <PersonAvatar name={emp.name} src={emp.avatar || emp.userId?.avatar} size="xs" className="w-6 h-6 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-white truncate max-w-[120px]">
                            {emp.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {emp.employeeCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAssignee(emp._id)}
                            className="p-0.5 ml-1 text-slate-400 hover:text-rose-500 transition cursor-pointer"
                            title="Remove Assignee"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Search & Filter Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2 relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={assigneeSearch}
                      onChange={(e) => setAssigneeSearch(e.target.value)}
                      placeholder="Search by name, ID, role, department..."
                      className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    />
                  </div>

                  <div>
                    <select
                      value={assigneeRoleFilter}
                      onChange={(e) => setAssigneeRoleFilter(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                    >
                      <option value="">All Roles</option>
                      {availableRoles.map((role) => (
                        <option key={role} value={role}>{role}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Rich Employee List */}
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1 border border-slate-100 dark:border-slate-800/80 p-2 rounded-2xl bg-slate-50/30 dark:bg-slate-950/20">
                  {filteredEmployees.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">
                      No employees match the current search or role filter.
                    </p>
                  ) : (
                    <>
                      {filteredEmployees.slice(0, visibleAssigneeLimit).map((emp) => {
                        const isSelected = formData.assigneeIds.includes(emp._id);
                        return (
                          <EmployeeOptionCard
                            key={emp._id}
                            emp={emp}
                            selected={isSelected}
                            onClick={() => handleToggleAssignee(emp._id)}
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
                      {filteredEmployees.length > visibleAssigneeLimit && (
                        <button
                          type="button"
                          onClick={() => setVisibleAssigneeLimit((v) => v + 25)}
                          className="w-full py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Show more ({filteredEmployees.length - visibleAssigneeLimit} remaining)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* SECTION 3 — TIMELINE & SCHEDULE */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-500" />
                    3. Timeline & Target Schedule
                  </h3>

                  {/* Planned Duration Pill */}
                  {durationDays !== null && !isDateRangeInvalid && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                      <Clock className="w-3 h-3" />
                      {durationDays} {durationDays === 1 ? 'day' : 'days'} planned duration
                    </span>
                  )}
                  {isDateRangeInvalid && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                      <AlertCircle className="w-3 h-3" />
                      Due Date cannot be earlier than Start Date
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Start Date */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Start Date
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="date"
                        value={formData.startDate}
                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>

                  {/* Due Date */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Target Due Date / Deadline
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      <input
                        type="date"
                        value={formData.dueDate}
                        onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                        className={`w-full pl-9 pr-3.5 py-2.5 rounded-xl border text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                          isDateRangeInvalid
                            ? 'border-rose-400 bg-rose-50/20 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 focus:ring-emerald-500/20 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* SECTION 4 — SUBTASKS & CHECKLIST BUILDER */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-amber-500" />
                    4. Subtasks & Granular Checklist ({formData.subtasks.length})
                  </h3>

                  {/* Template Loader */}
                  {taskTemplates.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <select
                        onChange={(e) => {
                          handleApplyTaskTemplate(e.target.value);
                          e.target.value = '';
                        }}
                        defaultValue=""
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                      >
                        <option value="" disabled>Load Checklist Template</option>
                        {taskTemplates.map((t) => (
                          <option key={t._id} value={t._id}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Subtask Input */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubtask();
                      }
                    }}
                    placeholder="Add granular checklist item (e.g. Write integration test)..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubtask}
                    disabled={!newSubtaskTitle.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-all disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </div>

                {/* Subtasks List */}
                {formData.subtasks.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {formData.subtasks.map((sub, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs"
                      >
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          <span className="w-5 h-5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold flex items-center justify-center text-slate-500 shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {sub.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="date"
                            value={sub.dueDate || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData((prev) => {
                                const updated = [...prev.subtasks];
                                updated[idx] = { ...updated[idx], dueDate: val };
                                return { ...prev, subtasks: updated };
                              });
                            }}
                            className="text-[11px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-300"
                            title="Subtask independent due date"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveSubtask(idx)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic text-center py-2">
                    No subtask checklist items defined yet.
                  </p>
                )}
              </section>

              {/* SECTION 5 — GOVERNANCE, DEPENDENCIES & RECURRENCE */}
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    5. Governance & Dependencies
                  </h3>
                </div>

                {/* Approval Requirement Toggle Card */}
                <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-800/80 transition-all">
                  <input
                    type="checkbox"
                    checked={formData.requiresApproval}
                    onChange={(e) => setFormData({ ...formData, requiresApproval: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded-md border-slate-300 text-emerald-600 focus:ring-emerald-500/20 cursor-pointer"
                  />
                  <div className="space-y-0.5 flex-1 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white block">
                      Require Manager / Squad Lead Sign-Off
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                      When enabled, assignee completion automatically routes the task to 'In Review' state until formally approved by an authorized manager.
                    </span>
                  </div>
                </label>

                {/* Task Dependencies Selector (DAG Cycle Protected) */}
                <TaskDependencySelector
                  dependencies={formData.dependencies}
                  onChange={(deps) => setFormData({ ...formData, dependencies: deps })}
                  availableTasks={projectTasks}
                  currentTaskId={task?._id}
                />

                {/* Recurring Schedule Config */}
                <RecurringTaskConfig
                  isRecurring={formData.isRecurring}
                  onToggleRecurring={(val) => setFormData({ ...formData, isRecurring: val })}
                  recurrence={formData.recurrence}
                  onChangeRecurrence={(rec) => setFormData({ ...formData, recurrence: rec })}
                />
              </section>

            </div>

            {/* Pinned Sticky Footer */}
            <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {formData.assigneeIds.length} assignee(s) · {formData.subtasks.length} subtask(s)
                {selectedProject && ` · Project: ${selectedProject.name}`}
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
                  {isEditing ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showUnsavedConfirm}
        title="Discard Task Draft?"
        message="You have unsaved task parameters, assignees, or subtasks. Closing now will discard them."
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
