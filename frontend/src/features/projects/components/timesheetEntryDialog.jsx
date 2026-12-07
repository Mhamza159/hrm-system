/**
 * @file timesheetEntryDialog.jsx
 * @description Log, edit or delete one timesheet entry. An entry is one task on one day; logging the
 * same task and day again updates that entry. Submitted and approved entries open read-only.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Lock, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { useLogTimeEntryMutation, useUpdateTimesheetMutation, useDeleteTimesheetMutation } from '../projectsApi.js';
import { useGetTasksQuery } from '../tasksApi.js';
import { Chip } from './projectParts.jsx';
import { ENTRY_STATUS, isEditable, isoDay, weekDays, dayName, dayNum, r2, todayIso, isFutureDay } from './timesheetParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const idOf = (v) => (v && typeof v === 'object' ? v._id : v) || '';
const CLOSED = ['completed', 'archived', 'cancelled'];

/**
 * @param entry    existing entry to edit (or view when locked); null to log a new one
 * @param preset   { projectId, taskId, date } to prefill a new entry
 * @param entries  this week's entries, for the daily total and the one-entry-per-task-day rule
 * @param canLog   timesheet.log; without it everything is read-only
 */
export function TimesheetEntryDialog({ open, onClose, entry = null, preset = null, monday, entries = [], projects = [], canLog }) {
  const editing = !!entry;
  const locked = editing && (!isEditable(entry) || !canLog);
  const [form, setForm] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setForm(
      entry
        ? { projectId: idOf(entry.projectId), taskId: idOf(entry.taskId), date: isoDay(entry.date), hours: String(entry.hours), taskDescription: entry.taskDescription || '', isBillable: entry.isBillable !== false }
        : { projectId: preset?.projectId || '', taskId: preset?.taskId || '', date: preset?.date || (weekDays(monday).some((d) => isoDay(d) === todayIso()) ? todayIso() : isoDay(monday)), hours: '8', taskDescription: '', isBillable: true }
    );
  }, [open, entry, preset, monday]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

  const { data: tasksRes, isFetching: tasksLoading } = useGetTasksQuery({ projectId: form.projectId, limit: 200 }, { skip: !open || !form.projectId || locked });
  const tasks = (tasksRes?.data || []).filter((t) => t.status !== 'cancelled' || t._id === form.taskId);

  const [logTime, { isLoading: logging }] = useLogTimeEntryMutation();
  const [updateEntry, { isLoading: saving }] = useUpdateTimesheetMutation();
  const [deleteEntry, { isLoading: deleting }] = useDeleteTimesheetMutation();
  const busy = logging || saving || deleting;

  // The entry already sitting in the chosen task-day slot, if any (other than the one being edited)
  const slot = useMemo(
    () => entries.find((e) => idOf(e.projectId) === form.projectId && idOf(e.taskId) === form.taskId && isoDay(e.date) === form.date && e._id !== entry?._id),
    [entries, form.projectId, form.taskId, form.date, entry]
  );
  const otherHoursThatDay = r2(entries.filter((e) => isoDay(e.date) === form.date && e._id !== entry?._id && e._id !== slot?._id).reduce((s, e) => s + e.hours, 0));

  const hours = Number(form.hours);
  const errors = {
    taskId: !form.taskId ? 'Pick the task this time was spent on.' : null,
    date: form.date && isFutureDay(form.date) ? 'Time can only be logged for today or earlier days.' : null,
    hours: !(hours >= 0.25 && hours <= 24) ? 'Enter between 0.25 and 24 hours.' : otherHoursThatDay + hours > 24 ? `This day already has ${otherHoursThatDay}h; a day cannot exceed 24h.` : null,
    taskDescription: (form.taskDescription || '').trim().length < 3 ? 'Describe the work in at least 3 characters.' : null,
    slot: editing && slot ? 'You already have an entry for this task on that day. Edit that entry instead.' : !editing && slot && !isEditable(slot) ? `That task and day already has a ${slot.status} entry, which is locked.` : null
  };
  const invalid = !form.projectId || Object.values(errors).some(Boolean);

  const save = async () => {
    if (invalid) return;
    const body = { hours: r2(hours), taskDescription: form.taskDescription.trim(), isBillable: nonBillable ? false : form.isBillable, taskId: form.taskId, date: form.date };
    try {
      if (editing) await updateEntry({ id: entry._id, ...body }).unwrap();
      else await logTime({ projectId: form.projectId, ...body }).unwrap();
      toast.success(editing ? 'Entry updated' : slot ? 'Entry updated for that task and day' : `Logged ${r2(hours)}h`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the entry. Check the fields and try again.');
    }
  };

  const remove = async () => {
    try {
      await deleteEntry(entry._id).unwrap();
      toast.success('Entry deleted');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the entry.');
    }
  };

  const openProjects = projects.filter((p) => !CLOSED.includes(p.status) || p._id === form.projectId);
  const project = projects.find((p) => p._id === form.projectId) || (entry?.projectId && typeof entry.projectId === 'object' ? entry.projectId : null);
  // Nobody pays for a non-billable project; the backend enforces the same
  const nonBillable = project?.billingType === 'non_billable';

  const footer = locked ? (
    <button type="button" className={btn.quiet} onClick={onClose}>
      Close
    </button>
  ) : (
    <>
      {editing && (confirmDelete ? (
        <span className="me-auto flex items-center gap-2">
          <span className="text-xs text-rose-600 dark:text-rose-400">Delete this entry?</span>
          <button type="button" className={btn.danger} onClick={remove} disabled={busy}>
            {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Delete
          </button>
          <button type="button" className={btn.ghost} onClick={() => setConfirmDelete(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button type="button" className={`${btn.ghost} me-auto text-rose-600 dark:text-rose-400`} onClick={() => setConfirmDelete(true)} disabled={busy}>
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      ))}
      <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>
        Cancel
      </button>
      <button type="button" className={btn.primary} onClick={save} disabled={busy || invalid}>
        {(logging || saving) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {editing ? 'Save changes' : hours > 0 ? `Log ${r2(hours)}h` : 'Log time'}
      </button>
    </>
  );

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={open}
      onClose={onClose}
      busy={busy}
      icon={locked ? Lock : Clock}
      title={locked ? 'Time entry' : editing ? 'Edit time entry' : 'Log time'}
      subtitle={editing ? <span className="inline-flex items-center gap-2">{dayName(entry.date)} {dayNum(entry.date)} <Chip meta={ENTRY_STATUS[entry.status]} /></span> : 'One entry per task per day. Logging the same task and day again updates it.'}
      footer={footer}
    >
      {locked ? (
        <div className="space-y-4 text-sm">
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {!canLog
              ? 'You can view this entry but not change it.'
              : entry.status === 'approved'
                ? 'Approved entries are locked for good.'
                : 'This entry is waiting for approval. Ask your approver to reject it if it needs a change.'}
          </p>
          <dl className="grid grid-cols-[7rem_1fr] gap-y-2 text-xs">
            <dt className="text-slate-500">Project</dt>
            <dd className="text-slate-900 dark:text-white">{project ? `${project.code} · ${project.name}` : '—'}</dd>
            <dt className="text-slate-500">Task</dt>
            <dd className="text-slate-900 dark:text-white">{entry.taskId ? `${entry.taskId.taskCode ? `${entry.taskId.taskCode} · ` : ''}${entry.taskId.title || ''}` : 'No task'}</dd>
            <dt className="text-slate-500">Hours</dt>
            <dd className="tabular-nums text-slate-900 dark:text-white">{entry.hours}h · {entry.isBillable ? 'Billable' : 'Non-billable'}</dd>
            <dt className="text-slate-500">Work done</dt>
            <dd className="whitespace-pre-wrap text-slate-900 dark:text-white">{entry.taskDescription}</dd>
          </dl>
        </div>
      ) : (
        <div className="space-y-4">
          {entry?.status === 'rejected' && entry.rejectionReason && (
            <p className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <b>Returned by your approver:</b> {entry.rejectionReason}. Saving moves it back to draft; submit the week again when ready.
              </span>
            </p>
          )}
          <Field label="Project" htmlFor="ts-project">
            {editing ? (
              <p className="flex h-10 items-center text-sm text-slate-700 dark:text-slate-200">{project ? `${project.code} · ${project.name}` : '—'}</p>
            ) : (
              <Select id="ts-project" className={inputCls} value={form.projectId || ''} onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value, taskId: '' }))}>
                <option value="">Choose a project</option>
                {openProjects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Task" htmlFor="ts-task" error={form.projectId && form.taskId === '' && !tasksLoading ? errors.taskId : null} hint={form.projectId && !tasksLoading && tasks.length === 0 ? 'This project has no tasks yet. Ask the project manager to add one.' : null}>
            <Select id="ts-task" className={inputCls} value={form.taskId || ''} onChange={set('taskId')} disabled={!form.projectId || tasksLoading}>
              <option value="">{tasksLoading ? 'Loading tasks…' : 'Choose a task'}</option>
              {tasks.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.taskCode ? `${t.taskCode} · ` : ''}
                  {t.title}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Day" htmlFor="ts-date" error={errors.date}>
              <Select id="ts-date" className={inputCls} value={form.date || ''} onChange={set('date')}>
                {weekDays(monday).map((d) => (
                  <option key={isoDay(d)} value={isoDay(d)} disabled={isFutureDay(isoDay(d))}>
                    {dayName(d)} {dayNum(d)}{isFutureDay(isoDay(d)) ? ' (future)' : ''}
                  </option>
                ))}
                {form.date && !weekDays(monday).some((d) => isoDay(d) === form.date) && <option value={form.date}>{form.date}</option>}
              </Select>
            </Field>
            <Field label="Hours" htmlFor="ts-hours" error={form.hours !== '' ? errors.hours : null}>
              <input id="ts-hours" type="number" inputMode="decimal" step="0.25" min="0.25" max="24" className={`${inputCls} tabular-nums`} value={form.hours ?? ''} onChange={set('hours')} />
            </Field>
          </div>
          {errors.slot && (
            <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {errors.slot}
            </p>
          )}
          {!editing && slot && isEditable(slot) && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              You already logged {slot.hours}h for this task that day. Saving replaces it.
            </p>
          )}
          <Field label="What did you work on?" htmlFor="ts-desc" error={form.taskDescription && errors.taskDescription}>
            <textarea id="ts-desc" rows={3} maxLength={1000} className={textareaCls} value={form.taskDescription || ''} onChange={set('taskDescription')} placeholder="e.g. Built the payment form and fixed validation" />
          </Field>
          <div className="space-y-1">
            <label className={`flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 ${nonBillable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
              <input type="checkbox" checked={!nonBillable && !!form.isBillable} disabled={nonBillable} onChange={set('isBillable')} className="h-4 w-4 rounded border-slate-300 text-[#00C471] focus:ring-[#00C471]" />
              Billable to the client
            </label>
            {nonBillable && <p className="text-xs text-slate-500 dark:text-slate-400">This project is non-billable, so its hours always count as non-billable.</p>}
            {project?.billingType === 'fixed' && <p className="text-xs text-slate-500 dark:text-slate-400">Fixed-price project: hours count toward cost and utilization, not the invoice.</p>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
