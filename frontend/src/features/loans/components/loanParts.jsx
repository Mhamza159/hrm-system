/**
 * @file loanParts.jsx
 * @description Shared pieces of the Loans & Advances screens: labels, money and month formatting,
 * the status pill, the dialog shell, the installment strip (one segment per monthly installment),
 * progress bars and the count-up used by headline figures.
 * Motion follows motion-foundations: transform/opacity only, CSS tokens in index.css, reduced motion respected.
 */

import React from 'react';
import { cn } from '../../../lib/utils.js';
// Generic pieces live in the shared kit; re-exported so loan screens keep importing from here
export { compact, initials, Avatar, btn, inputCls, textareaCls, cardCls, Field, Choice, Dialog, StaggerList, StaggerItem, useCountUp, CountUp, Progress } from '../../../components/common/kit.jsx';

/* ------------------------------------------------------------- formatting */

export const amt = (paisa) => Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK');
export const pkr = (paisa) => `PKR ${amt(paisa)}`;
export const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const monthName = (ym, style = 'short') => {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return '—';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: style, year: 'numeric' });
};
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const personName = (emp) => emp?.name || emp?.userId?.name || 'Employee';

/* ----------------------------------------------------------------- labels */

export const TYPE = { loan: 'Loan', advance: 'Salary advance' };
export const DISBURSEMENT = { bank_transfer: 'Bank transfer', cash: 'Cash', payroll_addition: 'With next salary' };
export const REPAYMENT_METHOD = { payroll: 'Payroll deduction', bank_transfer: 'Bank transfer', cash: 'Cash' };
export const PENDING = ['pending_recommendation', 'pending_hr', 'pending_admin'];

export const STATUS = {
  pending_recommendation: { label: 'With manager', tone: 'amber' },
  pending_hr: { label: 'With HR', tone: 'amber' },
  pending_admin: { label: 'Final approval', tone: 'violet' },
  approved: { label: 'Approved', tone: 'emerald' },
  active: { label: 'Repaying', tone: 'emerald' },
  closed: { label: 'Repaid', tone: 'slate' },
  rejected: { label: 'Declined', tone: 'rose' },
  cancelled: { label: 'Withdrawn', tone: 'slate' }
};
const TONE = {
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900/60',
  violet: 'bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:ring-violet-900/60',
  emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-[#00C471]/10 dark:text-emerald-300 dark:ring-[#00C471]/30',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900/60'
};
const DOT = { amber: 'bg-amber-500', violet: 'bg-violet-500', emerald: 'bg-[#00C471]', slate: 'bg-slate-400', rose: 'bg-rose-500' };

export function LoanStatus({ status, className }) {
  const s = STATUS[status] || { label: status, tone: 'slate' };
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap', TONE[s.tone], className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', DOT[s.tone])} aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function TypeTag({ type }) {
  return (
    <span
      className={cn(
        'rounded-md px-1.5 py-px text-[11px] font-semibold whitespace-nowrap',
        type === 'advance' ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300' : 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300'
      )}
    >
      {TYPE[type] || type}
    </span>
  );
}


/** One installment per segment, merged when payroll split a month into a paid part and a remainder. */
export function groupInstallments(schedule = []) {
  const byNo = new Map();
  for (const s of schedule) {
    const g = byNo.get(s.installmentNumber) || { installmentNumber: s.installmentNumber, dueMonth: s.dueMonth, amount: 0, paid: 0, parts: [] };
    g.amount += s.amount;
    if (s.status !== 'pending') g.paid += s.amount;
    g.parts.push(s);
    byNo.set(s.installmentNumber, g);
  }
  const now = thisMonth();
  return [...byNo.values()]
    .sort((a, b) => a.installmentNumber - b.installmentNumber)
    .map((g) => {
      const allPaid = g.paid >= g.amount;
      const how = g.parts.find((p) => p.status !== 'pending')?.status;
      return {
        ...g,
        state: allPaid ? (how === 'prepaid' ? 'prepaid' : how === 'waived' ? 'waived' : 'paid') : g.paid > 0 ? 'partial' : g.dueMonth < now ? 'overdue' : g.dueMonth === now ? 'due' : 'upcoming',
        paidAt: g.parts.find((p) => p.paidAt)?.paidAt
      };
    });
}

export const INSTALLMENT_STATE = {
  paid: { label: 'Deducted', seg: 'bg-[#00C471]', text: 'text-emerald-700 dark:text-emerald-300' },
  prepaid: { label: 'Prepaid', seg: 'bg-emerald-300 dark:bg-emerald-700', text: 'text-emerald-700 dark:text-emerald-300' },
  waived: { label: 'Waived', seg: 'bg-slate-300 dark:bg-slate-600', text: 'text-slate-500' },
  partial: { label: 'Part paid', seg: 'bg-gradient-to-r from-[#00C471] from-50% to-slate-200 to-50% dark:to-[#1A3125]', text: 'text-amber-700 dark:text-amber-300' },
  overdue: { label: 'Overdue', seg: 'bg-amber-400', text: 'text-amber-700 dark:text-amber-300' },
  due: { label: 'Due this month', seg: 'bg-slate-300 ring-2 ring-[#00C471]/50 dark:bg-slate-600', text: 'text-slate-700 dark:text-slate-200' },
  upcoming: { label: 'Upcoming', seg: 'bg-slate-200 dark:bg-[#1A3125]', text: 'text-slate-500 dark:text-slate-400' }
};

export function InstallmentStrip({ schedule, height = 'h-2.5', showLegend = false }) {
  const items = groupInstallments(schedule);
  if (!items.length) return null;
  const used = [...new Set(items.map((i) => i.state))];
  return (
    <div>
      <ol className="flex gap-[3px]" aria-label="Installments">
        {items.map((i, idx) => (
          <li
            key={i.installmentNumber}
            title={`#${i.installmentNumber} · ${monthName(i.dueMonth)} · ${pkr(i.amount)} · ${INSTALLMENT_STATE[i.state].label}`}
            className={cn('motion-rise flex-1 rounded-[3px]', height, INSTALLMENT_STATE[i.state].seg)}
            style={{ animationDelay: `${Math.min(idx, 24) * 25}ms` }}
          >
            <span className="sr-only">{`Installment ${i.installmentNumber}, ${monthName(i.dueMonth)}: ${INSTALLMENT_STATE[i.state].label}`}</span>
          </li>
        ))}
      </ol>
      {showLegend && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {used.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className={cn('h-2 w-2 rounded-sm', INSTALLMENT_STATE[s].seg)} /> {INSTALLMENT_STATE[s].label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const WAITING_ON = { pending_recommendation: 'your manager', pending_hr: 'HR', pending_admin: 'final approval' };

/** Review progress as connected steps with labels, plus who has the request now. */
export function ReviewSteps({ loan }) {
  const stages = [
    { key: 'submitted', label: 'Requested' },
    ...(loan.recommendation?.decision || loan.status === 'pending_recommendation' ? [{ key: 'pending_recommendation', label: 'Manager' }] : []),
    ...(loan.requiresSuperAdmin ? [] : [{ key: 'pending_hr', label: 'HR' }]),
    { key: 'pending_admin', label: 'Approval' }
  ];
  const at = stages.findIndex((s) => s.key === loan.status);
  return (
    <div className="min-w-0">
      <ol className="flex items-start" aria-label="Review progress">
        {stages.map((s, i) => {
          const done = i < at;
          const current = i === at;
          return (
            <li key={s.key} className="flex flex-1 flex-col items-center last:flex-none">
              <div className="flex w-full items-center">
                <span
                  className={cn(
                    'relative grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold',
                    done && 'bg-[#00C471] text-white',
                    current && 'bg-amber-100 text-amber-700 ring-2 ring-amber-400 dark:bg-amber-950/60 dark:text-amber-300',
                    !done && !current && 'bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500'
                  )}
                >
                  {current && <span className="absolute inset-0 animate-ping rounded-full bg-amber-400/40 motion-reduce:hidden" aria-hidden="true" />}
                  {done ? '✓' : i + 1}
                </span>
                {i < stages.length - 1 && <span className={cn('mx-1 h-0.5 flex-1 rounded-full', done ? 'bg-[#00C471]' : 'bg-slate-200 dark:bg-[#1A3125]')} aria-hidden="true" />}
              </div>
              <span className={cn('mt-1.5 self-start text-[11px] font-medium', current ? 'text-amber-700 dark:text-amber-300' : done ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400')}>
                {s.label}
                <span className="sr-only">{done ? ' done' : current ? ' in progress' : ' not yet'}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export const waitingOn = (loan) => WAITING_ON[loan.status] || '';

/** Where a request stands in its review path, as a compact stepper. */
export function ReviewPath({ loan }) {
  const stages = [
    ...(loan.recommendation?.decision || loan.status === 'pending_recommendation' ? [{ key: 'pending_recommendation', label: 'Manager' }] : []),
    ...(loan.requiresSuperAdmin ? [] : [{ key: 'pending_hr', label: 'HR' }]),
    { key: 'pending_admin', label: 'Final' }
  ];
  const at = stages.findIndex((s) => s.key === loan.status);
  return (
    <ol className="flex items-center gap-1" aria-label="Review path">
      {stages.map((s, i) => {
        const done = at === -1 ? ['active', 'closed'].includes(loan.status) : i < at;
        const current = i === at;
        return (
          <li key={s.key} className="flex items-center gap-1">
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                current ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' : done ? 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500'
              )}
            >
              {s.label}
            </span>
            {i < stages.length - 1 && <span className="h-px w-2 bg-slate-200 dark:bg-[#1A3125]" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
