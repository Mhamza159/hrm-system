/**
 * @file TaskModal.jsx
 * @description Create or edit a task (task.manage only; callers hide the entry points otherwise).
 * Sends only fields the backend accepts. New tasks always start as "To do" (status moves from the
 * task detail). Closed projects (completed / archived / cancelled) are not offered.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare, Hash, Calendar, Clock, Users, AlertCircle, Plus, Trash2, Search, Check, Sparkles, X, Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateTaskMutation, useUpdateTaskMutation, useGetTasksQuery } from '../tasksApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { useGetMilestonesQuery } from '../milestonesApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { useGetTemplatesQuery } from '../templatesApi.js';
import { TaskDependencySelector } from './TaskDependencySelector.jsx';
import { RecurringTaskConfig } from './RecurringTaskConfig.jsx';
import { EmployeeOptionCard, getEmployeeRoleName, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { TASK_PRIORITY } from './projectParts.jsx';
import { Avatar, Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { extractArray } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const CLOSED_PROJECT = ['completed', 'archived', 'cancelled'];
const toDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const idOf = (v) => (v && typeof v === 'object' ? v._id : v) || '';

const blankForm = (projectId) => ({
  title: '',
  taskCode: '',
  description: '',
  projectId,
  milestoneId: '',
  reviewerId: '',
  dependencies: [],
  isRecurring: false,
  recurrence: { frequency: 'weekly', interval: 1, endDate: null },
  assigneeIds: [],
  priority: 'medium',
  startDate: toDay(Date.now()),
  dueDate: toDay(Date.now() + 7 * 86_400_000),
  estimatedHours: '8',
  requiresApproval: false,
  subtasks: []
});

const fromTask = (task) => ({
  title: task.title || '',
  taskCode: task.taskCode || '',
  description: task.description || '',
  projectId: idOf(task.projectId),
  milestoneId: idOf(task.milestoneId),
  reviewerId: idOf(task.reviewerId),
  dependencies: (task.dependencies || []).map((d) => ({ taskId: idOf(d.taskId) || d, type: d.type || 'FS' })),
  isRecurring: Boolean(task.isRecurring),
  recurrence: task.recurrence || { frequency: 'weekly', interval: 1, endDate: null },
  assigneeIds: (task.assigneeIds || []).map(idOf),
  priority: task.priority || 'medium',
  startDate: toDay(task.startDate),
  dueDate: toDay(task.dueDate),
  estimatedHours: task.estimatedHours != null ? String(task.estimatedHours) : '0',
  requiresApproval: Boolean(task.requiresApproval),
  subtasks: (task.subtasks || []).map((s) => ({ _id: s._id, title: s.title, isCompleted: Boolean(s.isCompleted), dueDate: toDay(s.dueDate) }))
});

const sectionHead = 'flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#1A3125]';
const sectionTitle = 'flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white';

export const TaskModal = ({ isOpen, onClose, task = null, initialProjectId = '' }) => {
  const isEditing = Boolean(task);
  const [createTask, { isLoading: isCreating }] = useCreateTaskMutation();
  const [updateTask, { isLoading: isUpdating }] = useUpdateTaskMutation();
  const isSubmitting = isCreating || isUpdating;

  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 }, { skip: !isOpen });
  const { data: employeesRes } = useGetEmployeesQuery({ status: 'Active', limit: 200 }, { skip: !isOpen });
  const currentProjectId = idOf(task?.projectId);
  // Closed projects take no new work; a task already in one keeps showing its own project
  const projects = useMemo(() => extractArray(projectsRes).filter((p) => !CLOSED_PROJECT.includes(p.status) || p._id === currentProjectId), [projectsRes, currentProjectId]);
  const employees = useMemo(() => extractArray(employeesRes), [employeesRes]);

  const [formData, setFormData] = useState(() => blankForm(''));
  const set = (patch) => setFormData((prev) => ({ ...prev, ...patch }));
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [assigneeRoleFilter, setAssigneeRoleFilter] = useState('');
  const [visibleAssigneeLimit, setVisibleAssigneeLimit] = useState(25);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const { data: milestonesRes } = useGetMilestonesQuery(formData.projectId, { skip: !formData.projectId || !isOpen });
  const milestones = useMemo(() => extractArray(milestonesRes), [milestonesRes]);
  const { data: projectTasksRes } = useGetTasksQuery({ projectId: formData.projectId, limit: 100 }, { skip: !formData.projectId || !isOpen });
  const projectTasks = useMemo(() => extractArray(projectTasksRes), [projectTasksRes]);
  const { data: taskTemplatesRes } = useGetTemplatesQuery({ type: 'task' }, { skip: !isOpen });
  const taskTemplates = useMemo(() => extractArray(taskTemplatesRes), [taskTemplatesRes]);

  const openProjectIds = projects.map((p) => p._id).join(',');
  useEffect(() => {
    if (!isOpen) return;
    if (task) setFormData(fromTask(task));
    else {
      const ids = openProjectIds.split(',').filter(Boolean);
      setFormData(blankForm(ids.includes(initialProjectId) ? initialProjectId : ids[0] || ''));
    }
    setAssigneeSearch('');
    setAssigneeRoleFilter('');
    setVisibleAssigneeLimit(25);
    setNewSubtaskTitle('');
    setShowUnsavedConfirm(false);
  }, [task, isOpen, openProjectIds, initialProjectId]);

  const selectedProject = projects.find((p) => p._id === formData.projectId) || null;
  const selectedAssignees = formData.assigneeIds.map((id) => employees.find((e) => e._id === id)).filter(Boolean);
  const availableRoles = useMemo(() => [...new Set(employees.map(getEmployeeRoleName))], [employees]);
  const filteredEmployees = useMemo(
    () => employees.filter((emp) => matchesEmployeeQuery(emp, assigneeSearch) && (!assigneeRoleFilter || getEmployeeRoleName(emp) === assigneeRoleFilter)),
    [employees, assigneeSearch, assigneeRoleFilter]
  );
  // Reviewer is a user account; only employees with a login can review
  const reviewerOptions = employees.filter((e) => idOf(e.userId) && !formData.assigneeIds.includes(e._id));

  const isDateRangeInvalid = Boolean(formData.startDate && formData.dueDate && new Date(formData.dueDate) < new Date(formData.startDate));
  const durationDays = formData.startDate && formData.dueDate && !isDateRangeInvalid ? Math.round((new Date(formData.dueDate) - new Date(formData.startDate)) / 86_400_000) : null;
  const isFormValid = formData.title.trim().length >= 2 && Boolean(formData.projectId) && !isDateRangeInvalid;
  const isDirty = !isEditing && Boolean(formData.title.trim() || formData.description.trim() || formData.assigneeIds.length || formData.subtasks.length);

  const requestClose = () => {
    if (isSubmitting) return;
    if (isDirty) setShowUnsavedConfirm(true);
    else onClose();
  };

  const toggleAssignee = (empId) => set({ assigneeIds: formData.assigneeIds.includes(empId) ? formData.assigneeIds.filter((id) => id !== empId) : [...formData.assigneeIds, empId] });

  const addSubtask = () => {
    const title = newSubtaskTitle.trim();
    if (!title) return;
    set({ subtasks: [...formData.subtasks, { title, isCompleted: false, dueDate: formData.dueDate || '' }] });
    setNewSubtaskTitle('');
  };

  const applyTemplate = (tplId) => {
    const tpl = taskTemplates.find((t) => t._id === tplId);
    const items = tpl?.taskData?.checklist || (tpl?.taskData?.subtasks || []).map((s) => s.title);
    if (!items?.length) return;
    set({ subtasks: [...formData.subtasks, ...items.map((title) => ({ title, isCompleted: false, dueDate: formData.dueDate || '' }))] });
    toast.success(`Added ${items.length} checklist items from ${tpl.name}`);
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!isFormValid) {
      toast.error(isDateRangeInvalid ? 'The due date is before the start date. Move one of them.' : 'Add a title (2+ characters) and choose a project.');
      return;
    }
    const payload = {
      title: formData.title.trim(),
      description: formData.description.trim(),
      projectId: formData.projectId,
      assigneeIds: formData.assigneeIds,
      priority: formData.priority,
      startDate: formData.startDate ? new Date(formData.startDate).toISOString() : null,
      dueDate: formData.dueDate ? new Date(formData.dueDate).toISOString() : null,
      estimatedHours: Number(formData.estimatedHours || 0),
      requiresApproval: formData.requiresApproval,
      milestoneId: formData.milestoneId || null,
      dependencies: formData.dependencies.filter((d) => idOf(d.taskId)),
      isRecurring: formData.isRecurring,
      recurrence: formData.isRecurring ? formData.recurrence : undefined,
      subtasks: formData.subtasks.map((s) => ({ ...(s._id ? { _id: s._id } : {}), title: s.title, isCompleted: s.isCompleted, dueDate: s.dueDate ? new Date(s.dueDate).toISOString() : null }))
    };
    if (formData.reviewerId) payload.reviewerId = formData.reviewerId;
    if (formData.taskCode.trim()) payload.taskCode = formData.taskCode.trim().toUpperCase();

    try {
      if (task) {
        await updateTask({ id: task._id, ...payload }).unwrap();
        toast.success(`Saved ${payload.title}`);
      } else {
        await createTask(payload).unwrap();
        toast.success(`Created ${payload.title}`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the task. Check the fields and try again.');
    }
  };

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]"
        open={isOpen}
        onClose={requestClose}
        busy={isSubmitting}
       
        icon={CheckSquare}
        title={isEditing ? 'Edit task' : 'New task'}
        subtitle={isEditing ? task.taskCode || task.title : 'New tasks start in To do'}
        footer={
          <>
            <span className="me-auto hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
              {formData.assigneeIds.length} assignee{formData.assigneeIds.length === 1 ? '' : 's'} · {formData.subtasks.length} checklist item{formData.subtasks.length === 1 ? '' : 's'}
            </span>
            <button type="button" onClick={requestClose} disabled={isSubmitting} className={btn.quiet}>
              Cancel
            </button>
            <button type="button" onClick={handleSubmit} disabled={isSubmitting || !isFormValid} className={btn.primary}>
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEditing ? 'Save changes' : 'Create task'}
            </button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-7">
          {/* Basics */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>Basics</h3>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Project" htmlFor="task-project" hint={projects.length === 0 ? 'No open projects. Tasks can only be added to active projects.' : undefined}>
                <Select id="task-project" required value={formData.projectId} onChange={(e) => set({ projectId: e.target.value, milestoneId: '', dependencies: [] })} className={inputCls}>
                  <option value="">Choose a project</option>
                  {projects.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                      {p.code ? ` (${p.code})` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Milestone" optional htmlFor="task-milestone">
                <Select id="task-milestone" value={formData.milestoneId} onChange={(e) => set({ milestoneId: e.target.value })} disabled={!formData.projectId} className={`${inputCls} disabled:opacity-60`}>
                  <option value="">None</option>
                  {milestones.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} ({m.progress || 0}%)
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Task code" optional htmlFor="task-code" hint="Generated if left empty">
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input id="task-code" type="text" value={formData.taskCode} onChange={(e) => set({ taskCode: e.target.value.toUpperCase() })} placeholder={selectedProject?.code ? `${selectedProject.code}-T01` : 'Auto'} className={`${inputCls} pl-9 font-mono uppercase`} />
                </div>
              </Field>
            </div>
            <Field label="Title" htmlFor="task-title">
              <input id="task-title" type="text" required value={formData.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Write the database migration for invoices" className={inputCls} />
            </Field>
            <Field label="Description" optional htmlFor="task-desc">
              <textarea id="task-desc" rows={3} value={formData.description} onChange={(e) => set({ description: e.target.value })} placeholder="What done looks like: deliverables, tests, acceptance criteria" className={textareaCls} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Priority" htmlFor="task-priority">
                <Select id="task-priority" value={formData.priority} onChange={(e) => set({ priority: e.target.value })} className={inputCls}>
                  {Object.entries(TASK_PRIORITY).map(([v, m]) => (
                    <option key={v} value={v}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Estimated hours" htmlFor="task-est">
                <div className="relative">
                  <Clock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input id="task-est" type="number" min="0" max="1000" step="0.5" value={formData.estimatedHours} onChange={(e) => set({ estimatedHours: e.target.value })} className={`${inputCls} pl-9`} />
                </div>
              </Field>
            </div>
          </section>

          {/* Schedule */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Calendar className="h-4 w-4 text-slate-400" /> Schedule
              </h3>
              {durationDays != null && <span className="text-xs text-slate-500 dark:text-slate-400">{durationDays} day{durationDays === 1 ? '' : 's'}</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date" htmlFor="task-start">
                <input id="task-start" type="date" value={formData.startDate} onChange={(e) => set({ startDate: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Due date" htmlFor="task-due" error={isDateRangeInvalid ? 'The due date is before the start date.' : undefined}>
                <input id="task-due" type="date" value={formData.dueDate} onChange={(e) => set({ dueDate: e.target.value })} className={`${inputCls} ${isDateRangeInvalid ? '!border-rose-400' : ''}`} />
              </Field>
            </div>
          </section>

          {/* People */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Users className="h-4 w-4 text-slate-400" /> People
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">{formData.assigneeIds.length} selected</span>
            </div>

            {selectedAssignees.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedAssignees.map((emp) => (
                  <span key={emp._id} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 py-1 pl-1 pr-2 text-xs dark:border-[#00C471]/30 dark:bg-[#00C471]/10">
                    <Avatar name={emp.name} src={emp.avatar || emp.userId?.avatar} size="sm" />
                    <span className="max-w-[140px] truncate font-semibold text-slate-800 dark:text-white">{emp.name}</span>
                    <button type="button" onClick={() => toggleAssignee(emp._id)} aria-label={`Remove ${emp.name}`} className="rounded p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-3">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input type="search" value={assigneeSearch} onChange={(e) => setAssigneeSearch(e.target.value)} placeholder="Search by name, code, role or department" aria-label="Search employees" className={`${inputCls} pl-9`} />
              </div>
              <Select value={assigneeRoleFilter} onChange={(e) => setAssigneeRoleFilter(e.target.value)} aria-label="Filter by role" className={inputCls}>
                <option value="">All roles</option>
                {availableRoles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </Select>
            </div>

            <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-slate-100 p-2 dark:border-[#1A3125]">
              {filteredEmployees.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">No active employees match. Clear the search or role filter.</p>
              ) : (
                <>
                  {filteredEmployees.slice(0, visibleAssigneeLimit).map((emp) => {
                    const on = formData.assigneeIds.includes(emp._id);
                    return (
                      <EmployeeOptionCard
                        key={emp._id}
                        emp={emp}
                        selected={on}
                        onClick={() => toggleAssignee(emp._id)}
                        rightSlot={
                          <span className={`grid h-5 w-5 place-items-center rounded-md border ${on ? 'border-[#00C471] bg-[#00C471] text-white' : 'border-slate-300 dark:border-[#24402F]'}`}>
                            {on && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                          </span>
                        }
                      />
                    );
                  })}
                  {filteredEmployees.length > visibleAssigneeLimit && (
                    <button type="button" onClick={() => setVisibleAssigneeLimit((v) => v + 25)} className="w-full py-2 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400 cursor-pointer">
                      Show {Math.min(25, filteredEmployees.length - visibleAssigneeLimit)} more
                    </button>
                  )}
                </>
              )}
            </div>

            <Field label="Reviewer" optional htmlFor="task-reviewer" hint="Approves the work when it is submitted. Assignees can't review their own task.">
              <Select id="task-reviewer" value={formData.reviewerId} onChange={(e) => set({ reviewerId: e.target.value })} className={inputCls}>
                <option value="">Anyone who manages tasks</option>
                {formData.reviewerId && !reviewerOptions.some((e) => idOf(e.userId) === formData.reviewerId) && <option value={formData.reviewerId}>{task?.reviewerId?.name || 'Current reviewer'}</option>}
                {reviewerOptions.map((e) => (
                  <option key={e._id} value={idOf(e.userId)}>
                    {e.name}
                    {e.employeeCode ? ` (${e.employeeCode})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </section>

          {/* Checklist */}
          <section className="space-y-3">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <CheckSquare className="h-4 w-4 text-slate-400" /> Checklist ({formData.subtasks.length})
              </h3>
              {taskTemplates.length > 0 && (
                <label className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Sparkles className="h-3.5 w-3.5" />
                  <Select
                    value=""
                    onChange={(e) => applyTemplate(e.target.value)}
                    aria-label="Add items from a template"
                    className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300"
                  >
                    <option value="" disabled>
                      Add from template
                    </option>
                    {taskTemplates.map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSubtask();
                  }
                }}
                placeholder="Add a step and press Enter"
                aria-label="New checklist item"
                className={inputCls}
              />
              <button type="button" onClick={addSubtask} disabled={!newSubtaskTitle.trim()} className={`${btn.primary} h-10`}>
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {formData.subtasks.length > 0 ? (
              <ol className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                {formData.subtasks.map((sub, idx) => (
                  <li key={sub._id || idx} className="flex items-center gap-3 px-3 py-2">
                    <span className="w-5 shrink-0 text-right font-mono text-[11px] text-slate-400">{idx + 1}</span>
                    <span className={`min-w-0 flex-1 truncate text-sm ${sub.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}`}>{sub.title}</span>
                    <input
                      type="date"
                      value={sub.dueDate || ''}
                      max={formData.dueDate || undefined}
                      onChange={(e) => set({ subtasks: formData.subtasks.map((s, i) => (i === idx ? { ...s, dueDate: e.target.value } : s)) })}
                      aria-label={`Due date for ${sub.title}`}
                      className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300"
                    />
                    <button type="button" onClick={() => set({ subtasks: formData.subtasks.filter((_, i) => i !== idx) })} aria-label={`Remove ${sub.title}`} className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 cursor-pointer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-slate-400">No checklist yet. Steps make progress visible to the team.</p>
            )}
          </section>

          {/* Rules */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <ShieldCheck className="h-4 w-4 text-slate-400" /> Approval, dependencies and repeat
              </h3>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
              <input type="checkbox" checked={formData.requiresApproval} onChange={(e) => set({ requiresApproval: e.target.checked })} className="mt-0.5 h-4 w-4 accent-[#00C471]" />
              <span className="text-xs">
                <span className="block font-semibold text-slate-900 dark:text-white">Needs approval before it's done</span>
                <span className="block text-slate-500 dark:text-slate-400">Finishing the task sends it to review; the reviewer approves it.</span>
              </span>
            </label>
            {formData.projectId ? (
              <TaskDependencySelector dependencies={formData.dependencies} onChange={(deps) => set({ dependencies: deps })} availableTasks={projectTasks} currentTaskId={task?._id} />
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <AlertCircle className="h-3.5 w-3.5" /> Choose a project to add dependencies.
              </p>
            )}
            <RecurringTaskConfig isRecurring={formData.isRecurring} onToggleRecurring={(val) => set({ isRecurring: val })} recurrence={formData.recurrence} onChangeRecurrence={(rec) => set({ recurrence: rec })} />
          </section>
        </form>
      </Dialog>

      <Dialog
        open={showUnsavedConfirm}
        onClose={() => setShowUnsavedConfirm(false)}
        icon={AlertCircle}
        title="Discard this task?"
        subtitle="What you've entered will be lost."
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
        <p className="text-sm text-slate-600 dark:text-slate-300">The title, assignees and checklist you added won't be saved.</p>
      </Dialog>
    </>
  );
};
