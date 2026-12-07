/**
 * @file actionsParts.jsx
 * @description Retention action row and its dialogs (mark done with an outcome, edit due date / owner).
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2, Pencil, XCircle, Sparkles, Hand, NotebookPen } from 'lucide-react';
import { useUpdateRetentionActionMutation } from '../attritionApi.js';
import { ACTION_STATUS, RiskBadge } from './attritionParts.jsx';
import { Avatar, Dialog, Field, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const DAY = 86400000;
const chip = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset';

const SOURCE = {
  manual: { label: 'Manual', icon: Hand },
  ai_plan: { label: 'AI plan', icon: Sparkles },
  legacy_note: { label: 'Legacy note', icon: NotebookPen }
};

const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
/** "due in 3 days", "due today", "5 days overdue" (calendar days, local time) */
export const dueText = (d) => {
  const start = (x) => new Date(x).setHours(0, 0, 0, 0);
  const days = Math.round((start(d) - start(Date.now())) / DAY);
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  if (days > 1) return `due in ${days} days`;
  return days === -1 ? '1 day overdue' : `${-days} days overdue`;
};
const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export function ActionRow({ a, canManage, onDone, onEdit, onCancel, busy }) {
  const emp = a.employeeId || {};
  const href = `/attrition/employees/${a.scoreId || emp._id}`;
  const status = ACTION_STATUS[a.status] || ACTION_STATUS.open;
  const src = SOURCE[a.source] || SOURCE.manual;
  const SrcIcon = src.icon;
  return (
    <div className={cn(cardCls, 'flex flex-col gap-3 p-4 sm:flex-row sm:items-start', a.overdue && 'border-rose-200 dark:border-rose-500/30')}>
      <div className="flex min-w-0 flex-1 gap-3">
        <Avatar name={emp.name} src={emp.avatar} size="sm" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={href} className="truncate text-sm font-semibold text-slate-900 hover:text-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 rounded dark:text-white dark:hover:text-[#00C471]">
              {emp.name || 'Employee'}
            </Link>
            {a.currentRisk?.riskLevel && <RiskBadge level={a.currentRisk.riskLevel} />}
            {a.currentRisk?.riskScore != null && <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">score {a.currentRisk.riskScore}</span>}
            {a.departmentId?.name && <span className="text-[11px] text-slate-400">· {a.departmentId.name}</span>}
          </div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{a.type}</p>
          <p className="whitespace-pre-line break-words text-sm text-slate-600 dark:text-slate-300">{a.note}</p>
          {a.status === 'done' && a.outcome && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
              <span className="font-semibold">Outcome:</span> {a.outcome}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className={cn(chip, status.chip)}>{status.label}</span>
            <span className={cn(chip, 'bg-slate-50 text-slate-600 ring-slate-500/15 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10')}>
              <SrcIcon className="h-3 w-3" aria-hidden="true" /> {src.label}
            </span>
            <span>Owner: <span className="font-medium text-slate-700 dark:text-slate-200">{a.ownerName || '—'}</span></span>
            {a.dueDate ? (
              <span className={cn('inline-flex items-center gap-1', a.overdue && 'font-semibold text-rose-600 dark:text-rose-300')}>
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {fmtDate(a.dueDate)}
                {a.status === 'open' && <span>({dueText(a.dueDate)})</span>}
              </span>
            ) : (
              <span>No due date</span>
            )}
          </div>
        </div>
      </div>
      {canManage && a.status === 'open' && (
        <div className="flex shrink-0 flex-wrap gap-1.5 sm:flex-col sm:items-stretch">
          <button type="button" onClick={() => onDone(a)} className={btn.primary}>
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Mark done
          </button>
          <button type="button" onClick={() => onEdit(a)} className={btn.quiet}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </button>
          <button type="button" onClick={() => onCancel(a)} disabled={busy} className={btn.ghost}>
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Cancel action
          </button>
        </div>
      )}
    </div>
  );
}

/** Mark done: asks what happened (at least 3 characters) */
export function DoneDialog({ action, onClose }) {
  const [outcome, setOutcome] = useState('');
  const [update, { isLoading }] = useUpdateRetentionActionMutation();
  const ok = outcome.trim().length >= 3;
  const submit = async () => {
    try {
      await update({ id: action._id, status: 'done', outcome: outcome.trim() }).unwrap();
      toast.success('Action marked as done');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not update the action');
    }
  };
  return (
    <Dialog
      open={!!action}
      onClose={onClose}
      busy={isLoading}
      icon={CheckCircle2}
      title="Mark action as done"
      subtitle={action && `${action.type} for ${action.employeeId?.name || 'this employee'}`}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Back</button>
          <button type="button" onClick={submit} disabled={!ok || isLoading} className={btn.primary}>{isLoading ? 'Saving…' : 'Mark done'}</button>
        </>
      }
    >
      <Field label="What was the outcome?" htmlFor="action-outcome" hint="For example: agreed a 10% raise from next month; they said they plan to stay.">
        <textarea id="action-outcome" rows={4} maxLength={1000} value={outcome} onChange={(e) => setOutcome(e.target.value)} className={textareaCls} />
      </Field>
    </Dialog>
  );
}

/** Change due date and owner */
export function EditDialog({ action, owners, onClose }) {
  const [due, setDue] = useState(toInputDate(action?.dueDate));
  const [ownerId, setOwnerId] = useState(String(action?.ownerId || ''));
  const [update, { isLoading }] = useUpdateRetentionActionMutation();
  const submit = async () => {
    const body = { id: action._id, dueDate: due || null };
    if (ownerId && ownerId !== String(action.ownerId)) body.ownerId = ownerId;
    try {
      await update(body).unwrap();
      toast.success('Action updated');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not update the action');
    }
  };
  return (
    <Dialog
      open={!!action}
      onClose={onClose}
      busy={isLoading}
      icon={Pencil}
      title="Edit action"
      subtitle={action && `${action.type} for ${action.employeeId?.name || 'this employee'}`}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Back</button>
          <button type="button" onClick={submit} disabled={isLoading} className={btn.primary}>{isLoading ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Due date" htmlFor="action-due" optional>
          <input id="action-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Owner" htmlFor="action-owner" hint="The owner gets reminders when the action is due.">
          <Select id="action-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={inputCls}>
            {!owners.some((o) => String(o._id) === ownerId) && <option value={ownerId}>{action?.ownerName || 'Current owner'}</option>}
            {owners.map((o) => (
              <option key={o._id} value={o._id}>{o.name}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
