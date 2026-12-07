/**
 * @file TaskDetailModal.jsx
 * @description Everything about one task: a header with code, status control, priority and due date;
 * then tabs for overview (description, people, milestone, blocked-by), checklist, time, reviews,
 * comments, files and activity. Every control follows useProjectAccess():
 * - edit / checklist add & remove: canManageTasks
 * - status control, checklist toggles, submit for review: canMoveTaskStatus(task) (managers and assignees)
 * - review decision: canReview(task)
 * - log time: canLogTime
 */

import React, { useState } from 'react';
import { CheckSquare, Calendar, ShieldCheck, CheckCircle2, AlertTriangle, FolderKanban, Edit, Send, Loader2, Flag, Plus, Trash2, FileText, MessageSquare, History, Paperclip, Timer, Layers, Lock, Ban, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useGetTaskByIdQuery, useToggleSubtaskMutation, useManageSubtasksMutation, useSubmitTaskForReviewMutation, useUpdateTaskMutation } from '../tasksApi.js';
import { useLogTimeEntryMutation } from '../projectsApi.js';
import { TaskReviewModal, ReviewHistory } from './TaskReviewModal.jsx';
import AttachmentList from './AttachmentList.jsx';
import CommentThread from './CommentThread.jsx';
import ActivityTimeline from './ActivityTimeline.jsx';
import { Avatar, Dialog, Field, Progress, StaggerItem, StaggerList, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { Chip, TASK_PRIORITY, TASK_STATUS, hrs, useProjectAccess, tabBarCls, tabCls, tintBtn } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', icon: FileText },
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'time', label: 'Time', icon: Timer },
  { id: 'reviews', label: 'Reviews', icon: ShieldCheck },
  { id: 'comments', label: 'Comments', icon: MessageSquare },
  { id: 'files', label: 'Files', icon: Paperclip },
  { id: 'activity', label: 'Activity', icon: History }
];

const DAY = 86_400_000;
const ENTRY_TONE = { approved: 'emerald', submitted: 'amber', rejected: 'rose', draft: 'slate' };
// A cancelled predecessor will never finish, so the backend no longer counts it as blocking
const isOpenPredecessor = (t) => t && !['completed', 'cancelled'].includes(t.status);
const sectionTitle = 'flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400';
const emptyBox = 'rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400';

export const TaskDetailModal = ({ isOpen, onClose, taskId, onEdit }) => {
  const access = useProjectAccess();
  const { data: taskRes, isLoading: isTaskLoading, refetch } = useGetTaskByIdQuery(taskId, { skip: !isOpen || !taskId });
  const [toggleSubtask, { isLoading: isToggling }] = useToggleSubtaskMutation();
  const [manageSubtasks, { isLoading: isManagingSubtasks }] = useManageSubtasksMutation();
  const [submitForReview, { isLoading: isSubmitting }] = useSubmitTaskForReviewMutation();
  const [updateTask, { isLoading: isUpdatingStatus }] = useUpdateTaskMutation();
  const [logTimeEntry, { isLoading: isLoggingTime }] = useLogTimeEntryMutation();

  const [activeTab, setActiveTab] = useState('overview');
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [showLogForm, setShowLogForm] = useState(false);
  const [log, setLog] = useState(() => ({ date: new Date().toISOString().slice(0, 10), hours: '1', description: '', isBillable: true }));

  const task = taskRes?.data;
  const canManage = access.canManageTasks;
  const canWork = task ? access.canMoveTaskStatus(task) : false;
  const canReview = access.canReview(task);

  const subtasks = task?.subtasks || [];
  const doneCount = subtasks.filter((s) => s.isCompleted).length;
  const logged = task?.timesheets?.totalHours || 0;
  const estimate = task?.estimatedHours || 0;
  const isClosed = ['completed', 'cancelled'].includes(task?.status);
  const isOverdue = task?.dueDate && !isClosed && new Date(task.dueDate) < new Date();
  const overdueDays = isOverdue ? Math.ceil((Date.now() - new Date(task.dueDate)) / DAY) : 0;
  const deps = (task?.dependencies || []).map((d) => d.taskId).filter(Boolean);
  const blockers = deps.filter(isOpenPredecessor);

  const close = () => {
    setActiveTab('overview');
    setShowLogForm(false);
    onClose();
  };

  const fail = (err, fallback) => toast.error(err?.data?.message || fallback);

  const subtaskPayload = (list) =>
    list.map((s) => ({ title: s.title, isCompleted: s.isCompleted, dueDate: s.dueDate || null, assigneeId: s.assigneeId?._id || s.assigneeId || null }));

  const handleToggleSubtask = async (sub) => {
    try {
      await toggleSubtask({ id: task._id, subtaskId: sub._id, isCompleted: !sub.isCompleted }).unwrap();
    } catch (err) {
      fail(err, 'Could not update the checklist item. Try again.');
    }
  };

  const handleAddSubtask = async (e) => {
    e.preventDefault();
    const title = newSubtaskTitle.trim();
    if (!title) return;
    try {
      await manageSubtasks({ id: task._id, subtasks: [...subtaskPayload(subtasks), { title, isCompleted: false }] }).unwrap();
      setNewSubtaskTitle('');
      refetch();
    } catch (err) {
      fail(err, 'Could not add the item. Try again.');
    }
  };

  const handleDeleteSubtask = async (index) => {
    try {
      await manageSubtasks({ id: task._id, subtasks: subtaskPayload(subtasks.filter((_, i) => i !== index)) }).unwrap();
      refetch();
    } catch (err) {
      fail(err, 'Could not remove the item. Try again.');
    }
  };

  const handleStatusChange = async (status) => {
    if (status === task.status) return;
    try {
      const res = await updateTask({ id: task._id, status }).unwrap();
      const now = res?.data?.status || status;
      toast.success(now !== status ? `Sent for review: approval is required before it is done` : `Moved to ${TASK_STATUS[now]?.label.toLowerCase() || now}`);
      refetch();
    } catch (err) {
      fail(err, 'Could not change the status. Try again.');
    }
  };

  const handleSubmitForReview = async () => {
    try {
      await submitForReview({ id: task._id }).unwrap();
      toast.success('Submitted for review');
      refetch();
    } catch (err) {
      fail(err, 'Could not submit the task for review. Try again.');
    }
  };

  const handleLogTime = async (e) => {
    e.preventDefault();
    const hours = parseFloat(log.hours);
    if (!hours || hours <= 0 || hours > 24) return toast.error('Enter between 0.25 and 24 hours.');
    if (!log.description.trim()) return toast.error('Describe the work you did.');
    try {
      await logTimeEntry({ projectId: task.projectId?._id, taskId: task._id, date: log.date, hours, taskDescription: log.description.trim(), isBillable: log.isBillable }).unwrap();
      toast.success(`Logged ${hours}h`);
      setLog((l) => ({ ...l, description: '' }));
      setShowLogForm(false);
      refetch();
    } catch (err) {
      fail(err, 'Could not log time. Only active team members of the project can log time.');
    }
  };

  /* ----------------------------------------------------------------- header */

  const statusControl = task && (canWork ? (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Status</span>
      <Select
        value={task.status}
        onChange={(e) => handleStatusChange(e.target.value)}
        disabled={isUpdatingStatus}
        className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white pe-7 ps-2.5 text-xs font-semibold text-slate-800 focus:border-[#00C471] focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-100"
      >
        {Object.entries(TASK_STATUS).map(([v, m]) => (
          <option key={v} value={v}>
            {m.label}
          </option>
        ))}
      </Select>
      {isUpdatingStatus && <Loader2 className="absolute -right-5 h-3.5 w-3.5 animate-spin text-emerald-500" />}
    </label>
  ) : (
    <Chip meta={TASK_STATUS[task.status]} />
  ));

  const subtitle = task && (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {task.taskCode && <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">{task.taskCode}</span>}
      {task.projectId?.name && (
        <span className="inline-flex items-center gap-1">
          <FolderKanban className="h-3 w-3" />
          {task.projectId.name}
        </span>
      )}
      {task.milestoneId?.name && (
        <span className="inline-flex items-center gap-1">
          <Flag className="h-3 w-3" />
          {task.milestoneId.name}
        </span>
      )}
    </span>
  );

  const footer = task && (
    <>
      <span className="me-auto hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
        {doneCount}/{subtasks.length} checklist · {task.assigneeIds?.length || 0} assignee{task.assigneeIds?.length === 1 ? '' : 's'} · {hrs(logged)} logged
      </span>
      {access.canEditTask(task) && onEdit && (
        <button
          type="button"
          onClick={() => {
            close();
            onEdit(task);
          }}
          className={tintBtn.emerald}
        >
          <Edit className="h-3.5 w-3.5" /> Edit task
        </button>
      )}
      {canWork && !isClosed && task.status !== 'in_review' && (
        <button type="button" onClick={handleSubmitForReview} disabled={isSubmitting} className={btn.primary}>
          {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Submit for review
        </button>
      )}
      {canReview && (
        <button type="button" onClick={() => setIsReviewOpen(true)} className={btn.primary}>
          <ShieldCheck className="h-3.5 w-3.5" /> Review task
        </button>
      )}
    </>
  );

  /* ------------------------------------------------------------------- tabs */

  const overview = task && (
    <div className="space-y-6">
      {blockers.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Blocked by {blockers.length} unfinished task{blockers.length > 1 ? 's' : ''}: {blockers.map((b) => b.taskCode || b.title).join(', ')}. It can't be marked done until they are completed or cancelled.
          </span>
        </div>
      )}

      <section className="space-y-2">
        <h3 className={sectionTitle}>
          <FileText className="h-3.5 w-3.5" /> Description
        </h3>
        <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200">
          {task.description || <span className="italic text-slate-400">No description yet.</span>}
        </p>
      </section>

      <section className="space-y-2">
        <h3 className={sectionTitle}>
          <Users className="h-3.5 w-3.5" /> People
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(task.assigneeIds || []).map((a) => (
            <div key={a._id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
              <Avatar name={a.name} src={a.avatar} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{a.name}</p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  Assignee{a.designationId?.title ? ` · ${a.designationId.title}` : ''}
                </p>
              </div>
            </div>
          ))}
          {task.reviewerId?.name && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
              <Avatar name={task.reviewerId.name} src={task.reviewerId.avatar} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{task.reviewerId.name}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Reviewer</p>
              </div>
            </div>
          )}
          {!task.assigneeIds?.length && <p className={`${emptyBox} sm:col-span-2 lg:col-span-3`}>Nobody is assigned yet.{canManage ? ' Edit the task to assign someone.' : ''}</p>}
        </div>
        {task.reporterId?.name && <p className="text-[11px] text-slate-400">Created by {task.reporterId.name}</p>}
      </section>

      <section className="space-y-2">
        <h3 className={sectionTitle}>
          <Layers className="h-3.5 w-3.5" /> Depends on
        </h3>
        {deps.length === 0 ? (
          <p className={emptyBox}>This task doesn't wait on any other task.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
            {deps.map((d) => {
              const open = isOpenPredecessor(d);
              return (
                <li key={d._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    {open ? <Lock className="h-4 w-4 shrink-0 text-amber-500" /> : d.status === 'cancelled' ? <Ban className="h-4 w-4 shrink-0 text-slate-400" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
                    <span className="min-w-0">
                      <span className="block font-mono text-[10px] text-slate-400">{d.taskCode}</span>
                      <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{d.title}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[11px] text-slate-400">
                    {d.status === 'cancelled' && 'no longer blocks'}
                    <Chip meta={TASK_STATUS[d.status]} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {task.milestoneId?.name && (
        <section className="space-y-2">
          <h3 className={sectionTitle}>
            <Flag className="h-3.5 w-3.5" /> Milestone
          </h3>
          <div className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{task.milestoneId.name}</p>
              <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{task.milestoneId.progress || 0}%</span>
            </div>
            <Progress value={task.milestoneId.progress || 0} tone="blue" label="Milestone progress" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Due {task.milestoneId.dueDate ? new Date(task.milestoneId.dueDate).toLocaleDateString() : 'not set'} · {task.milestoneId.status?.replace('_', ' ')}
            </p>
          </div>
        </section>
      )}
    </div>
  );

  const checklist = task && (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Progress value={subtasks.length ? (doneCount / subtasks.length) * 100 : 0} label="Checklist progress" />
        <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {doneCount}/{subtasks.length} done
        </span>
      </div>
      {task.requiresApproval && subtasks.length > 0 && <p className="text-[11px] text-slate-400">When every item is checked, the task goes to review automatically.</p>}

      {canManage && (
        <form onSubmit={handleAddSubtask} className="flex gap-2">
          <input type="text" value={newSubtaskTitle} onChange={(e) => setNewSubtaskTitle(e.target.value)} placeholder="Add an item and press Enter" aria-label="New checklist item" maxLength={200} className={inputCls} />
          <button type="submit" disabled={isManagingSubtasks || !newSubtaskTitle.trim()} className={`${btn.primary} h-10`}>
            {isManagingSubtasks ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Add item
          </button>
        </form>
      )}

      {subtasks.length === 0 ? (
        <p className={emptyBox}>{canManage ? 'No checklist yet. Break the work into steps so progress is visible.' : 'This task has no checklist.'}</p>
      ) : (
        <StaggerList className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
          {subtasks.map((sub, index) => (
            <StaggerItem key={sub._id || index} className="group flex items-center gap-3 px-3 py-2.5">
              <label className={`flex min-w-0 flex-1 items-center gap-3 ${canWork ? 'cursor-pointer' : ''}`}>
                <input type="checkbox" checked={!!sub.isCompleted} disabled={!canWork || isToggling} onChange={() => handleToggleSubtask(sub)} className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[#00C471] disabled:cursor-default" />
                <span className="min-w-0">
                  <span className={`block truncate text-sm ${sub.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}`}>{sub.title}</span>
                  {sub.assigneeId?.name && <span className="block text-[11px] text-slate-400">{sub.assigneeId.name}</span>}
                </span>
              </label>
              {sub.completedAt && <span className="shrink-0 text-[11px] text-slate-400">{new Date(sub.completedAt).toLocaleDateString()}</span>}
              {canManage && (
                <button type="button" onClick={() => handleDeleteSubtask(index)} disabled={isManagingSubtasks} aria-label={`Remove ${sub.title}`} title="Remove" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 opacity-60 transition hover:bg-slate-100 hover:text-rose-600 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-[#1A3125] cursor-pointer">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </StaggerItem>
          ))}
        </StaggerList>
      )}
    </div>
  );

  const ts = task?.timesheets || {};
  const time = task && (
    <div className="space-y-5">
      <div className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{hrs(logged)}</span> logged {estimate ? <>of {hrs(estimate)} estimated</> : '(no estimate)'}
          </p>
          {estimate > 0 && logged > estimate && <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">{hrs(logged - estimate)} over</span>}
        </div>
        {estimate > 0 && <Progress value={(logged / estimate) * 100} tone={logged > estimate ? 'orange' : 'emerald'} label="Logged against estimate" />}
        <dl className="grid grid-cols-3 gap-2 pt-1 text-xs">
          {[
            ['Approved', ts.approvedHours],
            ['Waiting for approval', ts.pendingHours],
            ['Draft', ts.draftHours]
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-slate-400">{k}</dt>
              <dd className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">{hrs(v || 0)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex items-center justify-between">
        <h3 className={sectionTitle}>
          <Timer className="h-3.5 w-3.5" /> Entries
        </h3>
        {access.canLogTime && !showLogForm && (
          <button type="button" onClick={() => setShowLogForm(true)} className={btn.primary}>
            <Plus className="h-3.5 w-3.5" /> Log time
          </button>
        )}
      </div>

      {showLogForm && (
        <form onSubmit={handleLogTime} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-[#00C471]/25 dark:bg-[#00C471]/5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Date" htmlFor="log-date">
              <input id="log-date" type="date" value={log.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setLog((l) => ({ ...l, date: e.target.value }))} className={inputCls} required />
            </Field>
            <Field label="Hours" htmlFor="log-hours">
              <input id="log-hours" type="number" step="0.25" min="0.25" max="24" value={log.hours} onChange={(e) => setLog((l) => ({ ...l, hours: e.target.value }))} className={inputCls} required />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={log.isBillable} onChange={(e) => setLog((l) => ({ ...l, isBillable: e.target.checked }))} className="h-4 w-4 accent-[#00C471]" />
              Billable
            </label>
          </div>
          <Field label="What did you work on?" htmlFor="log-desc">
            <textarea id="log-desc" rows={2} value={log.description} onChange={(e) => setLog((l) => ({ ...l, description: e.target.value }))} className={textareaCls} required />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowLogForm(false)} className={btn.quiet}>
              Cancel
            </button>
            <button type="submit" disabled={isLoggingTime} className={btn.primary}>
              {isLoggingTime && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save entry
            </button>
          </div>
        </form>
      )}

      {ts.entries?.length ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
          {ts.entries.map((entry) => (
            <li key={entry._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 items-center gap-3">
                <Avatar name={entry.employeeId?.name} src={entry.employeeId?.avatar} size="sm" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                    {entry.employeeId?.name || 'Team member'} <span className="font-normal text-slate-400">· {new Date(entry.date).toLocaleDateString()}</span>
                  </span>
                  <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{entry.taskDescription}</span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-white">{hrs(entry.hours)}</span>
                <Chip meta={{ label: entry.status, tone: ENTRY_TONE[entry.status] || 'slate' }} className="capitalize" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyBox}>No time logged on this task yet.{access.canLogTime ? ' Use “Log time” to record your work.' : ''}</p>
      )}
    </div>
  );

  const reviews = task && (
    <div className="space-y-4">
      {task.status === 'completed' && task.approvedAt && (
        <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-[#00C471]/25 dark:bg-[#00C471]/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Approved by {task.approvedBy?.name || 'a manager'} on {new Date(task.approvedAt).toLocaleDateString()}
            {task.approvalNotes && <span className="block italic">“{task.approvalNotes}”</span>}
          </span>
        </p>
      )}
      <ReviewHistory history={task.reviewHistory} />
    </div>
  );

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]" open={Boolean(isOpen && taskId)} onClose={close} icon={CheckSquare} title={task?.title || 'Loading task…'} subtitle={subtitle} footer={footer}>
        {isTaskLoading || !task ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
            Loading task…
          </div>
        ) : (
          <div className="space-y-5">
            {/* Key facts */}
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:bg-[#0A110D]">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400">Status</p>
                <div className="flex items-center gap-2">{statusControl}</div>
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400">Priority</p>
                <Chip meta={TASK_PRIORITY[task.priority] || TASK_PRIORITY.medium} />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400">Due</p>
                <p className={`flex items-center gap-1.5 text-sm font-semibold ${isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                  <Calendar className="h-3.5 w-3.5" />
                  {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No due date'}
                </p>
                {isOverdue && <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{overdueDays} day{overdueDays > 1 ? 's' : ''} overdue</p>}
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400">Time</p>
                <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                  {hrs(logged)} <span className="font-normal text-slate-400">/ {estimate ? hrs(estimate) : 'no estimate'}</span>
                </p>
                {estimate > 0 && <Progress value={(logged / estimate) * 100} tone={logged > estimate ? 'orange' : 'emerald'} label="Logged against estimate" />}
              </div>
            </div>

            {task.status === 'in_review' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs text-violet-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  {canReview ? 'This task is waiting for your review.' : `Waiting for review${task.reviewerId?.name ? ` by ${task.reviewerId.name}` : ''}.`}
                </span>
                <button type="button" onClick={() => setIsReviewOpen(true)} className={canReview ? btn.primary : btn.quiet}>
                  {canReview ? 'Review task' : 'View submission'}
                </button>
              </div>
            )}
            {task.status === 'blocked' && blockers.length === 0 && (
              <p className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Marked blocked. Add a comment so the team knows what it is waiting on.
              </p>
            )}

            <div role="tablist" aria-label="Task sections" className={tabBarCls}>
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const on = activeTab === tab.id;
                const badge = tab.id === 'checklist' && subtasks.length ? `${doneCount}/${subtasks.length}` : tab.id === 'time' && logged ? hrs(logged) : tab.id === 'reviews' && task.reviewHistory?.length ? task.reviewHistory.length : null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setActiveTab(tab.id)}
                    className={tabCls(on)}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                    {badge != null && <span className="rounded-full bg-black/10 px-1.5 font-mono text-[10px] dark:bg-white/10">{badge}</span>}
                  </button>
                );
              })}
            </div>

            <div role="tabpanel">
              {activeTab === 'overview' && overview}
              {activeTab === 'checklist' && checklist}
              {activeTab === 'time' && time}
              {activeTab === 'reviews' && reviews}
              {activeTab === 'comments' && <CommentThread entityType="Task" entityId={task._id} title="Comments" />}
              {activeTab === 'files' && <AttachmentList entityType="Task" entityId={task._id} title="Files" />}
              {activeTab === 'activity' && <ActivityTimeline targetType="task" targetId={task._id} title="Activity" />}
            </div>
          </div>
        )}
      </Dialog>

      {task && <TaskReviewModal isOpen={isReviewOpen} onClose={() => setIsReviewOpen(false)} task={task} />}
    </>
  );
};
