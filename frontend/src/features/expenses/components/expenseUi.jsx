/**
 * @file expenseUi.jsx
 * @description Shared pieces of the Expenses screens: money and date formatting, the status pill,
 * the claim journey (submitted → review → approved → paid), policy flags, the private receipt
 * loader and the category limit meter. Generic controls come from components/common/kit.jsx.
 */

import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { AlertTriangle, Copy, Clock3 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { Progress } from '../../../components/common/kit.jsx';

export const pkr = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;

export const formatDay = (value) => {
  const d = new Date(value);
  return value && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
};

export const formatDateTime = (value) => {
  const d = new Date(value);
  return value && !Number.isNaN(d.getTime())
    ? d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';
};

/** "3d", "5h", "just now": how long a claim has been waiting. */
export const waitingFor = (value) => {
  const ms = Date.now() - new Date(value).getTime();
  if (!value || Number.isNaN(ms)) return '—';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
};

export const PENDING = ['pending_manager', 'pending_admin'];
export const todayIso = () => new Date().toISOString().slice(0, 10);

const TONE = {
  violet: 'bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900/60',
  teal: 'bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:ring-teal-900/60',
  cyan: 'bg-cyan-50 text-cyan-800 ring-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:ring-cyan-900/60',
  red: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900/60',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900/60'
};
const DOT = { violet: 'bg-violet-500', teal: 'bg-teal-500', cyan: 'bg-cyan-500', red: 'bg-red-500', slate: 'bg-slate-400', amber: 'bg-amber-500' };

// Status colours follow DESIGN.md §4: pending violet, approved teal, rejected red, paid cyan
export const STATUS_META = {
  pending_manager: { label: 'With manager', tone: 'violet' },
  pending_admin: { label: 'Final approval', tone: 'violet' },
  approved: { label: 'Approved', tone: 'teal' },
  rejected: { label: 'Rejected', tone: 'red' },
  reimbursed: { label: 'Paid', tone: 'cyan' },
  cancelled: { label: 'Withdrawn', tone: 'slate' }
};

export function ExpenseStatusBadge({ status, reimbursement, className = '' }) {
  const meta = STATUS_META[status] || { label: status, tone: 'slate' };
  const label = status === 'approved' && reimbursement?.method === 'payroll' ? 'In next payroll' : meta.label;
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONE[meta.tone], className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', DOT[meta.tone])} aria-hidden="true" />
      {label}
    </span>
  );
}

export const PILL_TONES = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900/60',
  ...TONE,
  rose: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900/60'
};

export function CategoryPill({ tone = 'slate', children, className = '' }) {
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', PILL_TONES[tone] || PILL_TONES.slate, className)}>{children}</span>;
}
export const Pill = CategoryPill;

/* ------------------------------------------------------------- journey */

/** Where a claim is: submitted, in review, approved, paid (or stopped). */
export function ClaimJourney({ claim, compact = false }) {
  const stopped = ['rejected', 'cancelled'].includes(claim.status);
  const steps = [
    { key: 'submitted', label: 'Submitted' },
    { key: 'review', label: claim.status === 'pending_admin' ? 'Final approval' : 'Review' },
    { key: 'approved', label: 'Approved' },
    { key: 'paid', label: claim.reimbursement?.method === 'payroll' && claim.status === 'approved' ? 'In payroll' : 'Paid' }
  ];
  const at = { pending_manager: 1, pending_admin: 1, approved: 2, reimbursed: 4, rejected: 1, cancelled: 1 }[claim.status] ?? 0;
  return (
    <ol className="flex items-start" aria-label="Claim progress">
      {steps.map((s, i) => {
        const done = i < at;
        const current = i === at && !stopped;
        const failed = stopped && i === at;
        return (
          <li key={s.key} className="flex flex-1 flex-col items-center last:flex-none">
            <div className="flex w-full items-center">
              <span
                className={cn(
                  'relative grid shrink-0 place-items-center rounded-full font-bold',
                  compact ? 'h-4 w-4 text-[9px]' : 'h-5 w-5 text-[10px]',
                  done && 'bg-[#00C471] text-white',
                  current && 'bg-violet-100 text-violet-700 ring-2 ring-violet-400 dark:bg-violet-950/60 dark:text-violet-300',
                  failed && 'bg-red-100 text-red-600 ring-2 ring-red-400 dark:bg-red-950/60 dark:text-red-300',
                  !done && !current && !failed && 'bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500'
                )}
              >
                {current && <span className="absolute inset-0 animate-ping rounded-full bg-violet-400/40 motion-reduce:hidden" aria-hidden="true" />}
                {done ? '✓' : failed ? '×' : i + 1}
              </span>
              {i < steps.length - 1 && <span className={cn('mx-1 h-0.5 flex-1 rounded-full', i < at ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} aria-hidden="true" />}
            </div>
            {!compact && (
              <span className={cn('mt-1.5 self-start text-[11px] font-medium', current ? 'text-violet-700 dark:text-violet-300' : failed ? 'text-red-600 dark:text-red-300' : done ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400')}>
                {failed ? STATUS_META[claim.status].label : s.label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* --------------------------------------------------------------- flags */

export const FLAG = {
  possible_duplicate: { label: 'Possible duplicate', hint: 'Same amount, category and day as another claim', icon: Copy },
  late_submission: { label: 'Submitted late', hint: 'Spent more than 90 days before it was claimed', icon: Clock3 }
};

export function PolicyFlags({ flags = [], className }) {
  if (!flags.length) return null;
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {flags.map((f) => {
        const meta = FLAG[f] || { label: f, icon: AlertTriangle };
        const Icon = meta.icon;
        return (
          <span key={f} title={meta.hint} className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-px text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <Icon className="h-3 w-3" aria-hidden="true" /> {meta.label}
          </span>
        );
      })}
    </span>
  );
}

/* ------------------------------------------------------------- receipts */

export const isPdf = (claim) => claim?.receiptMimeType === 'application/pdf' || /\.pdf(\?|$)/i.test(claim?.receiptUrl || '');

/** Loads a claim's receipt through the authenticated endpoint and returns a local object URL. */
export function useReceipt(claim) {
  const accessToken = useSelector((state) => state.auth?.accessToken);
  const [state, setState] = useState({ url: null, loading: false, error: false });
  const id = claim?.receiptUrl ? claim._id : null;
  useEffect(() => {
    if (!id) {
      setState({ url: null, loading: false, error: false });
      return undefined;
    }
    let url = null;
    let alive = true;
    const ctrl = new AbortController();
    // Never leave the viewer on a skeleton: give up after 20 s and show the error
    const timer = setTimeout(() => ctrl.abort(), 20000);
    setState({ url: null, loading: true, error: false });
    fetch(`/api/v1/expenses/${id}/receipt`, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, signal: ctrl.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (alive) setState({ url, loading: false, error: false });
      })
      .catch(() => alive && setState({ url: null, loading: false, error: true }))
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      ctrl.abort();
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, accessToken]);
  return state;
}

/* --------------------------------------------------------------- limits */

/** How much of a monthly category limit is used: a meter with the amount left. */
export function LimitMeter({ used = 0, limit = 0, adding = 0, label = 'this month' }) {
  if (!limit) return null;
  const after = used + adding;
  const pct = Math.min(100, Math.round((after / limit) * 100));
  const over = after > limit;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between gap-3 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          {pkr(after)} of {pkr(limit)} {label}
        </span>
        <span className={cn('font-semibold tabular-nums', over ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200')}>
          {over ? `${pkr(after - limit)} over` : `${pkr(limit - after)} left`}
        </span>
      </div>
      <Progress value={pct} tone={over ? 'orange' : pct > 80 ? 'amber' : 'emerald'} label={`Monthly limit used ${label}`} />
    </div>
  );
}
