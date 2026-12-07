/**
 * @file employeeStates.jsx
 * @description Small shared pieces for the Overview, Employees and Employee profile pages:
 * pulse skeleton block, error and empty states, axis props and date formatters.
 */

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { btn, cardCls } from '../../../components/common/kit.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');

export const axisProps = (t) => ({ tick: t.tick, axisLine: false, tickLine: false });
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtShort = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—');

export function Pulse({ className }) {
  return <div className={cn('animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]', className)} aria-hidden="true" />;
}

export function ErrorState({ title = 'Could not load this page', message, onRetry }) {
  return (
    <div className={cn(cardCls, 'flex flex-col items-center gap-3 px-6 py-12 text-center')} role="alert">
      <AlertCircle className="h-8 w-8 text-rose-500 dark:text-rose-300" aria-hidden="true" />
      <div>
        <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
        {message && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{message}</p>}
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className={btn.quiet}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className={cn(cardCls, 'flex flex-col items-center gap-3 px-6 py-14 text-center')}>
      {Icon && (
        <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
      )}
      <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
      {children && <div className="max-w-md text-sm text-slate-500 dark:text-slate-400">{children}</div>}
      {action}
    </div>
  );
}
