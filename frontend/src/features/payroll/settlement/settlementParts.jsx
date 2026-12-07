/**
 * @file settlementParts.jsx
 * @description Shared pieces of the exit settlement screens: status and exit-type labels,
 * the status badge, clearance summary, a comment dialog for review decisions, and the
 * "start settlement" dialog.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { X, CircleDashed, CheckCircle2, PauseCircle, XCircle, Clock, FileCheck2, Wallet, AlertTriangle, PackageX } from 'lucide-react';
import { useCreateSettlementMutation } from '../payrollApi.js';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

export const STATUS = {
  draft: { label: 'Draft', icon: CircleDashed, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  pending_approval: { label: 'Awaiting approval', icon: Clock, cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' },
  approved: { label: 'Approved, unpaid', icon: FileCheck2, cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60' },
  paid: { label: 'Paid', icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
  on_hold: { label: 'On hold', icon: PauseCircle, cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60' },
  rejected: { label: 'Rejected', icon: XCircle, cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60' },
  cancelled: { label: 'Cancelled', icon: XCircle, cls: 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700' }
};
export const EXIT_TYPES = {
  resignation: 'Resignation',
  termination: 'Termination',
  retirement: 'Retirement',
  contract_end: 'End of contract',
  other: 'Other'
};
export const METHOD = { bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque' };
export const CLEARANCE_AREAS = { it: 'IT', hr: 'HR', finance: 'Finance', department: 'Department', admin: 'Admin' };

export const money = (paisa) => `PKR ${Math.round(Math.abs(Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export function SettlementStatus({ status }) {
  const m = STATUS[status] || STATUS.draft;
  const Icon = m.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap', m.cls)}>
      <Icon className="w-3 h-3" aria-hidden="true" />
      {m.label}
    </span>
  );
}

/** Clearance in one line: progress, what is pending, assets still out. */
export function ClearanceSummary({ clearance, compact = false }) {
  if (!clearance) return <span className="text-xs text-slate-400">—</span>;
  const done = clearance.status === 'completed' && !clearance.activeAssets?.length;
  const notStarted = clearance.status === 'not_started';
  return (
    <div className="min-w-[9rem]">
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        {done ? (
          <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Cleared
          </span>
        ) : notStarted ? (
          <span className="text-slate-500 inline-flex items-center gap-1">
            <CircleDashed className="w-3.5 h-3.5" /> Not started
          </span>
        ) : (
          <span className="text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> {clearance.progressPercent}% cleared
          </span>
        )}
      </div>
      {!notStarted && (
        <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className={cn('h-full rounded-full', done ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${Math.max(4, clearance.progressPercent)}%` }} />
        </div>
      )}
      {!compact && (clearance.pendingCategories?.length > 0 || clearance.activeAssets?.length > 0) && (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          {clearance.pendingCategories?.length > 0 && <>Pending: {clearance.pendingCategories.map((c) => CLEARANCE_AREAS[c] || c).join(', ')}</>}
          {clearance.activeAssets?.length > 0 && (
            <span className="ml-1 inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
              <PackageX className="w-3 h-3" /> {clearance.activeAssets.length} asset{clearance.activeAssets.length === 1 ? '' : 's'} out
            </span>
          )}
        </p>
      )}
    </div>
  );
}

const field =
  'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00C471]/40';
export const inputCls = cn(field, 'h-9');
export const textareaCls = cn(field, 'py-2 min-h-[5rem]');
export const btn = {
  primary: 'h-9 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
  quiet: 'h-9 px-3 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer',
  danger: 'h-9 px-3 inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer',
  dangerSolid: 'h-9 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer'
};

/** A centred dialog with a title, body and footer; Escape and the backdrop close it. */
export function Dialog({ open, title, subtitle, onClose, children, footer, width = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="min-h-full flex items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-label={title} className={cn('w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl', width)}>
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
              {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 grid place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="px-5 py-4 space-y-4">{children}</div>
          {footer && <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/** Review decision with a written reason (return, hold, reject, cancel). */
export function CommentDialog({ open, title, subtitle, label = 'Comment', confirmText, danger, loading, onClose, onConfirm, children }) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText('');
  }, [open]);
  const ok = text.trim().length >= 3;
  return (
    <Dialog
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={danger ? btn.dangerSolid : btn.primary} disabled={!ok || loading} onClick={() => onConfirm(text.trim())}>
            {loading ? 'Saving…' : confirmText}
          </button>
        </>
      }
    >
      {children}
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
        <span>{label}</span>
        <textarea className={textareaCls} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus />
      </label>
    </Dialog>
  );
}

/** Starts a settlement for someone on the eligible list and opens it. */
export function StartSettlementDialog({ person, onClose }) {
  const navigate = useNavigate();
  const [create, { isLoading }] = useCreateSettlementMutation();
  const [form, setForm] = useState({});
  useEffect(() => {
    if (person) setForm({ exitType: person.suggestedExitType, lastWorkingDate: isoDay(person.lastWorkingDate), waiveNotice: false, waiverReason: '', remarks: '' });
  }, [person]);
  if (!person) return null;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const valid = form.lastWorkingDate && (!form.waiveNotice || form.waiverReason.trim().length >= 3);

  const submit = async () => {
    try {
      const res = await create({ employeeId: person._id, ...form }).unwrap();
      toast.success(`Settlement ${res.data.reference} prepared for ${person.name}.`);
      onClose();
      navigate(`/payroll/settlement/${res.data._id}`);
    } catch (err) {
      toast.error(err?.data?.message || 'The settlement could not be prepared.');
    }
  };

  return (
    <Dialog
      open
      title={`Settle ${person.name}`}
      subtitle="The system works out every amount from payroll, leave, loan and expense records. You can add adjustments next."
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn.primary} disabled={!valid || isLoading} onClick={submit}>
            <Wallet className="w-4 h-4" /> {isLoading ? 'Calculating…' : 'Prepare settlement'}
          </button>
        </>
      }
    >
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
          <span>Exit type</span>
          <Select className={inputCls} value={form.exitType || ''} onChange={set('exitType')}>
            {Object.entries(EXIT_TYPES).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
          <span>Last working date</span>
          <input type="date" className={inputCls} value={form.lastWorkingDate || ''} onChange={set('lastWorkingDate')} required />
        </label>
      </div>
      {person.noticePeriodDays ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
          <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" className="mt-1 accent-[#00C471]" checked={form.waiveNotice || false} onChange={set('waiveNotice')} />
            <span>
              Waive the notice period
              <span className="block text-xs text-slate-500">{person.noticePeriodDays}-day notice. Any days not served are otherwise recovered at the daily gross rate.</span>
            </span>
          </label>
          {form.waiveNotice && <input className={inputCls} placeholder="Why the notice is waived" value={form.waiverReason} onChange={set('waiverReason')} maxLength={300} />}
        </div>
      ) : null}
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 space-y-1">
        <span>
          Note <span className="font-normal text-slate-400">(optional)</span>
        </span>
        <input className={inputCls} value={form.remarks || ''} onChange={set('remarks')} maxLength={300} placeholder="Anything the approver should know" />
      </label>
    </Dialog>
  );
}
