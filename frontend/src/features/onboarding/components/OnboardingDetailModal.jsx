/**
 * @file OnboardingDetailModal.jsx
 * @description One new hire's onboarding checklist: tasks by category with complete / undo,
 * a due-date timeline and the details. HR actions (add task, remind, welcome email, cancel) sit in the footer.
 */

import React, { useMemo, useState } from 'react';
import { UserCheck, ListChecks, CalendarClock, Info, Plus, BellRing, Mail, Ban, CheckCircle2, Circle, AlertCircle, User } from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetOnboardingByIdQuery,
  useResendWelcomeEmailMutation,
  useAddChecklistTaskMutation,
  useRemindChecklistMutation,
  useCancelChecklistMutation
} from '../onboardingApi.js';
import { CATEGORIES, CATEGORY_ORDER, ASSIGNEES, ChecklistStatusChip, CategoryChip, PersonCell, empInfo, fmtDate, dueInfo, isoDate } from './lifecycleKit.jsx';
import { TaskActions, useLifecycleMe } from './onboardingParts.jsx';
import { RadialGauge, Meter, fmtDateTime } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn, Chip } from '../../projects/components/projectParts.jsx';
import { Dialog, Avatar, btn, inputCls, textareaCls, Field } from '../../../components/common/kit.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { Select } from '../../../components/common/Select.jsx';

const OPEN = ['pending', 'in_progress'];
const TABS = [
  ['tasks', 'Tasks', ListChecks],
  ['timeline', 'Timeline', CalendarClock],
  ['details', 'Details', Info]
];
const EMPTY_TASK = { title: '', description: '', category: 'hr', roleAssignee: 'hr', dueDate: '' };

export const OnboardingDetailModal = ({ isOpen, onClose, checklistId, initialChecklist }) => {
  const [tab, setTab] = useState('tasks');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY_TASK);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { canWork } = useLifecycleMe();

  const { data, error, isFetching, refetch } = useGetOnboardingByIdQuery(checklistId, { skip: !isOpen || !checklistId });
  const chk = data?.data || initialChecklist;

  const [resendWelcome, { isLoading: resending }] = useResendWelcomeEmailMutation();
  const [addTask, { isLoading: addingTask }] = useAddChecklistTaskMutation();
  const [remind, { isLoading: reminding }] = useRemindChecklistMutation();
  const [cancelChecklist, { isLoading: cancelling }] = useCancelChecklistMutation();

  const tasks = useMemo(() => chk?.tasks || [], [chk]);
  const groups = useMemo(() => {
    const order = [...CATEGORY_ORDER, ...new Set(tasks.map((t) => t.category).filter((c) => !CATEGORY_ORDER.includes(c)))];
    return order.map((cat) => ({ cat, items: tasks.filter((t) => t.category === cat) })).filter((g) => g.items.length);
  }, [tasks]);
  const timeline = useMemo(
    () => [...tasks].sort((a, b) => (a.dueDate ? new Date(a.dueDate) : Infinity) - (b.dueDate ? new Date(b.dueDate) : Infinity)),
    [tasks]
  );

  if (!chk) return null;
  const p = empInfo(chk.employeeId);
  const isOpenChk = OPEN.includes(chk.status);
  const cancelled = chk.status === 'cancelled';
  const done = chk.completedTasks ?? tasks.filter((t) => t.completed).length;
  const total = chk.totalTasks ?? tasks.length;
  const progress = chk.progressPercent ?? (total ? Math.round((done / total) * 100) : 0);

  const call = async (request, fallback) => {
    try {
      const r = await request.unwrap();
      toast.success(r?.message || fallback);
      return true;
    } catch (err) {
      toast.error(err?.data?.message || 'Something went wrong');
      return false;
    }
  };

  const submitTask = async (e) => {
    e.preventDefault();
    if (draft.title.trim().length < 3) return toast.error('Give the task a title of at least 3 characters');
    const body = { id: chk._id, kind: 'onboarding', title: draft.title.trim(), category: draft.category, roleAssignee: draft.roleAssignee };
    if (draft.description.trim()) body.description = draft.description.trim();
    if (draft.dueDate) body.dueDate = draft.dueDate;
    if (await call(addTask(body), 'Task added')) {
      setDraft(EMPTY_TASK);
      setAdding(false);
    }
  };

  const confirmCancel = async () => {
    if (reason.trim().length < 3) return toast.error('Give a reason of at least 3 characters');
    if (await call(cancelChecklist({ id: chk._id, kind: 'onboarding', reason: reason.trim() }), 'Onboarding cancelled')) {
      setCancelOpen(false);
      setReason('');
    }
  };

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const footer = (
    <>
      <Can perform="onboard.manage">
        <div className="mr-auto flex flex-wrap gap-2">
          <button
            type="button"
            className={tintBtn.emerald}
            disabled={!isOpenChk}
            onClick={() => {
              setTab('tasks');
              setAdding(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add task
          </button>
          <button type="button" className={tintBtn.sky} disabled={!isOpenChk || reminding} onClick={() => call(remind({ id: chk._id, kind: 'onboarding' }), 'Reminders sent')}>
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" /> {reminding ? 'Sending…' : 'Remind owners'}
          </button>
          <button type="button" className={tintBtn.violet} disabled={cancelled || resending} onClick={() => call(resendWelcome(chk._id), `Welcome email sent to ${p.name}`)}>
            <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {resending ? 'Sending…' : 'Resend welcome email'}
          </button>
          <button type="button" className={tintBtn.rose} disabled={!isOpenChk} onClick={() => setCancelOpen(true)}>
            <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Cancel onboarding
          </button>
        </div>
      </Can>
      <button type="button" className={btn.quiet} onClick={onClose}>
        Close
      </button>
    </>
  );

  return (
    <>
      <Dialog
        open={isOpen}
        onClose={onClose}
        icon={UserCheck}
        title={`Onboarding: ${p.name}`}
        subtitle={[p.code, p.designation, p.department].filter(Boolean).join(' · ')}
        width="max-w-4xl"
        height="h-[85vh]"
        footer={footer}
      >
        <div className="space-y-5">
          <div className="grid items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-[#1A3125] dark:bg-[#0A110D] sm:grid-cols-[1fr_220px]">
            <div className="space-y-3">
              <PersonCell employee={chk.employeeId} size="lg" />
              <div className="flex flex-wrap items-center gap-1.5">
                <ChecklistStatusChip status={chk.status} />
                {chk.overdueTasks > 0 && isOpenChk && <Chip meta={{ label: `${chk.overdueTasks} overdue`, tone: 'rose' }} />}
                <Chip meta={{ label: `Joining ${fmtDate(chk.employeeId?.joiningDate || chk.startDate)}`, tone: 'slate' }} />
              </div>
              {cancelled && chk.cancelReason && (
                <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                  <span className="font-semibold">Cancelled:</span> {chk.cancelReason}
                </p>
              )}
            </div>
            <RadialGauge value={progress} label="Progress" caption={`${done} of ${total} tasks`} statusOverride={cancelled ? 'neutral' : chk.overdueTasks > 0 && isOpenChk ? 'warning' : 'good'} />
          </div>

          {error && !data && <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} title="Could not load the full checklist" />}

          <div className={tabBarCls} role="tablist" aria-label="Checklist sections">
            {TABS.map(([k, l, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tabCls(tab === k)} onClick={() => setTab(k)}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {l}
              </button>
            ))}
          </div>

          {tab === 'tasks' && (
            <div className="space-y-5">
              {adding && (
                <form onSubmit={submitTask} className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-[#00C471]/25 dark:bg-[#00C471]/5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Add a task</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Title" htmlFor="ob-task-title">
                      <input id="ob-task-title" required minLength={3} maxLength={200} value={draft.title} onChange={set('title')} className={inputCls} />
                    </Field>
                    <Field label="Due date" htmlFor="ob-task-due" optional>
                      <input id="ob-task-due" type="date" min={isoDate(new Date())} value={draft.dueDate} onChange={set('dueDate')} className={inputCls} />
                    </Field>
                    <Field label="Category" htmlFor="ob-task-cat">
                      <Select id="ob-task-cat" value={draft.category} onChange={set('category')} className={inputCls}>
                        {CATEGORY_ORDER.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORIES[c].long}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Assigned to" htmlFor="ob-task-role" hint="The owner is picked from this role.">
                      <Select id="ob-task-role" value={draft.roleAssignee} onChange={set('roleAssignee')} className={inputCls}>
                        {Object.entries(ASSIGNEES).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Field label="Description" htmlFor="ob-task-desc" optional>
                    <textarea id="ob-task-desc" rows={2} maxLength={1000} value={draft.description} onChange={set('description')} className={textareaCls} />
                  </Field>
                  <div className="flex justify-end gap-2">
                    <button type="button" className={btn.ghost} onClick={() => setAdding(false)} disabled={addingTask}>
                      Cancel
                    </button>
                    <button type="submit" className={btn.primary} disabled={addingTask}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {addingTask ? 'Adding…' : 'Add task'}
                    </button>
                  </div>
                </form>
              )}

              {groups.length === 0 && <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">This checklist has no tasks yet.</p>}

              {groups.map(({ cat, items }) => {
                const d = items.filter((t) => t.completed).length;
                return (
                  <section key={cat} className="space-y-2">
                    <div className="flex items-center gap-3">
                      <CategoryChip category={cat} />
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {d} of {items.length} done
                      </span>
                      <div className="ml-auto w-28">
                        <Meter value={d} max={items.length} label={`${CATEGORIES[cat]?.label || cat} progress`} />
                      </div>
                    </div>
                    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                      {items.map((t) => (
                        <TaskRow key={t._id} task={t} actionable={!cancelled && canWork(chk, t)} />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}

          {tab === 'timeline' &&
            (timeline.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">No tasks to place on the timeline.</p>
            ) : (
              <ol className="relative ml-3 space-y-4 border-l border-slate-200 pl-6 dark:border-[#1A3125]">
                {timeline.map((t) => {
                  const due = dueInfo(t.dueDate, t.completed);
                  const late = !t.completed && due.tone === 'rose';
                  const Icon = t.completed ? CheckCircle2 : late ? AlertCircle : Circle;
                  return (
                    <li key={t._id} className="relative">
                      <span
                        className={`absolute -left-[35px] top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white dark:bg-[#111D17] ${
                          t.completed ? 'text-[#00a85a] dark:text-[#00C471]' : late ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.dueDate ? fmtDate(t.dueDate) : 'No due date'}</p>
                      <p className={`text-sm font-semibold ${t.completed ? 'text-slate-500 line-through dark:text-slate-400' : 'text-slate-900 dark:text-white'}`}>{t.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <CategoryChip category={t.category} />
                        <Chip meta={t.completed ? { label: `Done ${fmtDate(t.completedAt)}`, tone: 'emerald' } : due} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            ))}

          {tab === 'details' && (
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Template">{chk.templateId?.name || 'Built-in defaults'}</Detail>
              <Detail label="Joining date">{fmtDate(chk.employeeId?.joiningDate || chk.startDate)}</Detail>
              <Detail label="Checklist started">{fmtDate(chk.startDate)}</Detail>
              <Detail label="Completed on">{chk.completedDate ? fmtDate(chk.completedDate) : 'Not yet'}</Detail>
              <Detail label="Manager">{chk.employeeId?.managerId ? <PersonCell employee={chk.employeeId.managerId} size="sm" sub={chk.employeeId.managerId.employeeCode || 'Manager'} /> : 'No manager set'}</Detail>
              <Detail label="Email">{p.email ? <a href={`mailto:${p.email}`} className="text-[#049856] hover:underline dark:text-emerald-300">{p.email}</a> : '—'}</Detail>
              <Detail label="Department">{p.department || '—'}</Detail>
              <Detail label="Designation">{p.designation || '—'}</Detail>
            </dl>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        isOpen={cancelOpen}
        title="Cancel this onboarding?"
        message={`${p.name}'s open tasks will stop and owners will no longer see them. This cannot be undone.`}
        confirmText="Cancel onboarding"
        cancelText="Keep it"
        confirmVariant="danger"
        icon={Ban}
        isLoading={cancelling}
        onConfirm={confirmCancel}
        onCancel={() => !cancelling && setCancelOpen(false)}
        details={
          <label className="block">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Reason (required)</span>
            <textarea rows={3} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="For example: offer withdrawn before joining" className={`${textareaCls} mt-1.5`} />
          </label>
        }
      />
    </>
  );
};

function Detail({ label, children }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{children}</dd>
    </div>
  );
}

function TaskRow({ task: t, actionable }) {
  const owner = t.ownerId && typeof t.ownerId === 'object' ? t.ownerId : null;
  const doneBy = t.completedBy && typeof t.completedBy === 'object' ? t.completedBy : null;
  return (
    <li className="flex flex-col gap-3 bg-white p-4 transition-colors hover:bg-slate-50/70 dark:bg-[#111D17] dark:hover:bg-[#13221B] sm:flex-row sm:items-start">
      {t.completed ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-label="Done" />
      ) : (
        <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 dark:text-slate-600" aria-label="Open" />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className={`text-sm font-semibold ${t.completed ? 'text-slate-500 line-through dark:text-slate-400' : 'text-slate-900 dark:text-white'}`}>{t.title}</p>
        {t.description && <p className="text-xs text-slate-500 dark:text-slate-400">{t.description}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            {owner ? <Avatar name={owner.name} src={owner.avatar} size="sm" /> : <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />}
            {owner?.name || (t.ownerId ? 'Assigned' : 'Unassigned')}
          </span>
          <span className="text-slate-500 dark:text-slate-400">Role: {ASSIGNEES[t.roleAssignee] || t.roleAssignee}</span>
          {!t.completed && <Chip meta={dueInfo(t.dueDate)} />}
        </div>
        {t.completed && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            Done {fmtDateTime(t.completedAt)}
            {doneBy?.name && ` by ${doneBy.name}`}
          </p>
        )}
        {t.notes && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-[#0A110D] dark:text-slate-300">{t.notes}</p>}
      </div>
      {actionable && <TaskActions task={t} />}
    </li>
  );
}
