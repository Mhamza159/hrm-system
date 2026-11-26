/**
 * @file TaskModal.jsx
 * @description Dialog for authoring and editing project tasks with multi-assignees and subtask checklist builder.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 */

import React, { useState, useEffect } from 'react';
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
  Loader2,
  ShieldCheck,
  Building2,
  Flag
} from 'lucide-react';
import { useCreateTaskMutation, useUpdateTaskMutation, useGetTasksQuery } from '../tasksApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { TaskDependencySelector } from './TaskDependencySelector.jsx';
import { RecurringTaskConfig } from './RecurringTaskConfig.jsx';
import { useGetTemplatesQuery } from '../templatesApi.js';
import { toast } from 'sonner';
import { extractArray } from '../../../lib/utils.js';

export const TaskModal = ({ isOpen, onClose, task = null, initialProjectId = '' }) => {
  const [createTask, { isLoading: isCreating }] = useCreateTaskMutation();
  const [updateTask, { isLoading: isUpdating }] = useUpdateTaskMutation();
  const isLoading = isCreating || isUpdating;

  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 });
  const { data: employeesRes } = useGetEmployeesQuery({ limit: 100 });

  const projects = extractArray(projectsRes).filter((p) => p.status !== 'archived');
  const employees = extractArray(employeesRes);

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
    estimatedHours: '',
    requiresApproval: false,
    subtasks: []
  });

  const { data: milestonesRes } = useGetMilestonesQuery(formData.projectId, {
    skip: !formData.projectId
  });
  const milestones = milestonesRes?.data || [];

  const { data: projectTasksRes } = useGetTasksQuery(
    { projectId: formData.projectId, limit: 100 },
    { skip: !formData.projectId }
  );
  const projectTasks = projectTasksRes?.data || [];

  const { data: taskTemplatesRes } = useGetTemplatesQuery({ type: 'task' }, { skip: !isOpen });
  const taskTemplates = taskTemplatesRes?.data || [];

  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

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

  useEffect(() => {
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
        estimatedHours: task.estimatedHours ? task.estimatedHours.toString() : '',
        requiresApproval: Boolean(task.requiresApproval),
        subtasks: (task.subtasks || []).map((s) => ({
          _id: s._id,
          title: s.title,
          isCompleted: Boolean(s.isCompleted),
          dueDate: s.dueDate ? new Date(s.dueDate).toISOString().split('T')[0] : ''
        }))
      });
    } else {
      setFormData({
        title: '',
        taskCode: '',
        description: '',
        projectId: initialProjectId || projects[0]?._id || '',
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
    setNewSubtaskTitle('');
  }, [task, isOpen, projects.length, initialProjectId]);

  if (!isOpen) return null;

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

  const handleToggleAssignee = (empId) => {
    setFormData((prev) => {
      const exists = prev.assigneeIds.includes(empId);
      return {
        ...prev,
        assigneeIds: exists ? prev.assigneeIds.filter((id) => id !== empId) : [...prev.assigneeIds, empId]
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.title.trim() || !formData.projectId) {
      toast.error('Task Title and Project selection are required');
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {task ? 'Edit Task & Checklist' : 'Create Project Task'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Define task parameters, assignees, deadlines, and granular subtask items
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Project, Milestone & Task Code */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Target Project <span className="text-destructive">*</span>
              </label>
              <select
                required
                value={formData.projectId}
                onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              >
                <option value="">Select Project</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Milestone (Optional)
              </label>
              <select
                value={formData.milestoneId}
                onChange={(e) => setFormData({ ...formData, milestoneId: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              >
                <option value="">None (Standalone)</option>
                {milestones.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.code} - {m.name} ({m.progress}%)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5 flex items-center justify-between">
                <span>Task Code {!task && <span className="text-muted-foreground font-normal">(Auto if empty)</span>}</span>
                {task && <span className="text-destructive">*</span>}
              </label>
              <div className="relative">
                <Hash className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={task ? 'e.g. PRJ-001-T01' : 'Auto-generated if empty'}
                  value={formData.taskCode}
                  onChange={(e) => setFormData({ ...formData, taskCode: e.target.value.toUpperCase() })}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                />
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Task Title <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Architect PostgreSQL migration schema and foreign keys"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Task Description & Acceptance Criteria
            </label>
            <textarea
              rows={2}
              placeholder="Technical specifications, steps to reproduce, or acceptance criteria..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Multi-Assignee Picker */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-muted-foreground" />
                Assignees ({formData.assigneeIds.length} selected)
              </span>
              <span className="text-[11px] text-muted-foreground">Select one or more employees</span>
            </label>
            <div className="max-h-32 overflow-y-auto p-2 rounded-lg border border-input bg-muted/20 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {employees.map((emp) => {
                const isSelected = formData.assigneeIds.includes(emp._id);
                return (
                  <button
                    key={emp._id}
                    type="button"
                    onClick={() => handleToggleAssignee(emp._id)}
                    className={`flex items-center gap-2 p-1.5 rounded-md text-left text-xs transition border ${
                      isSelected
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'bg-background border-border text-foreground hover:bg-muted'
                    }`}
                  >
                    <div className="h-2 w-2 rounded-full shrink-0 bg-emerald-500" style={{ opacity: isSelected ? 1 : 0.2 }} />
                    <span className="truncate">{emp.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Priority, Status & Estimated Hours */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Priority
              </label>
              <select
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition capitalize"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="completed">Completed</option>
                <option value="blocked">Blocked</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Estimated Hours
              </label>
              <div className="relative">
                <Clock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="8"
                  value={formData.estimatedHours}
                  onChange={(e) => setFormData({ ...formData, estimatedHours: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                />
              </div>
            </div>
          </div>

          {/* Schedule Dates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Start Date
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="date"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground mb-1.5">
                Due Date
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="date"
                  value={formData.dueDate}
                  onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                />
              </div>
            </div>
          </div>

          {/* Approval Requirement Toggle */}
          <div className="flex items-center gap-3 p-3 rounded-xl border border-border bg-muted/20">
            <input
              type="checkbox"
              id="requiresApprovalCheck"
              checked={formData.requiresApproval}
              onChange={(e) => setFormData({ ...formData, requiresApproval: e.target.checked })}
              className="h-4 w-4 rounded border-input text-emerald-600 focus:ring-emerald-500/20 cursor-pointer"
            />
            <label htmlFor="requiresApprovalCheck" className="text-xs text-foreground cursor-pointer select-none">
              <span className="font-semibold block">Require Manager / Squad Lead Sign-off</span>
              <span className="text-muted-foreground">Assignee completion automatically transitions task to 'In Review' until authorized.</span>
            </label>
          </div>

          {/* Task Dependencies (DAG Cycle Protected) */}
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

          {/* Subtask Checklist Builder */}
          <div className="space-y-2 pt-2 border-t border-border">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-foreground">
                Subtask Checklist ({formData.subtasks.length} items)
              </label>
              {taskTemplates.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[11px] text-muted-foreground">Template:</span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      handleApplyTaskTemplate(e.target.value);
                      e.target.value = '';
                    }}
                    className="px-2 py-0.5 text-[11px] rounded bg-muted/40 border border-border text-foreground focus:outline-none"
                  >
                    <option value="" disabled>Apply Checklist...</option>
                    {taskTemplates.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Add subtask step (e.g. Write integration test fixture)..."
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {formData.subtasks.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {formData.subtasks.map((sub, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-lg border border-border bg-muted/30 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono text-[10px] text-muted-foreground">{idx + 1}.</span>
                      <span className="truncate text-foreground font-medium">{sub.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubtask(idx)}
                      className="p-1 text-muted-foreground hover:text-destructive transition"
                      title="Remove subtask"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-input bg-background text-foreground hover:bg-muted transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {task ? 'Update Task' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
