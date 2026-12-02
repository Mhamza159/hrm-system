/**
 * @file PayrollParts.jsx
 * @description Shared pieces for the payroll pages: PKR formatting (amounts are integer paisa),
 * month names, run status badge, month stamp and a pager.
 */

import React from 'react';
import { ChevronLeft, ChevronRight, Clock, Eye, FileCheck2, CheckCircle2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Integer paisa → "PKR 1,234,567". `compact` gives "PKR 1.2M" for headline numbers. */
export const formatPkr = (paisa, { compact = false } = {}) => {
  const pkr = (Number(paisa) || 0) / 100;
  if (compact && Math.abs(pkr) >= 1_000_000) return `PKR ${(pkr / 1_000_000).toFixed(pkr >= 10_000_000 ? 0 : 1)}M`;
  if (compact && Math.abs(pkr) >= 100_000) return `PKR ${Math.round(pkr / 1000).toLocaleString('en-PK')}K`;
  return `PKR ${Math.round(pkr).toLocaleString('en-PK')}`;
};

export const RUN_STATUS = {
  draft: { label: 'Draft', icon: Clock, cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' },
  review: { label: 'In review', icon: Eye, cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60' },
  approved: { label: 'Approved', icon: FileCheck2, cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60' },
  paid: { label: 'Paid', icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' }
};

export function RunStatusBadge({ status }) {
  const meta = RUN_STATUS[status];
  if (!meta) {
    return <span className="inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold text-slate-600 border-slate-200 bg-slate-50 capitalize">{status || '—'}</span>;
  }
  const Icon = meta.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap', meta.cls)}>
      <Icon className="w-3 h-3" />
      {meta.label}
    </span>
  );
}

/** Month stamp: short month over year, e.g. OCT / 2026. */
export function MonthStamp({ month, year, muted = false }) {
  return (
    <div
      className={cn(
        'w-12 shrink-0 rounded-xl border overflow-hidden flex flex-col items-center bg-white dark:bg-slate-900',
        muted ? 'border-slate-200 dark:border-slate-700 opacity-70' : 'border-emerald-200 dark:border-emerald-800/60'
      )}
    >
      <span className={cn('w-full text-center text-[9px] font-bold text-white py-0.5', muted ? 'bg-slate-400 dark:bg-slate-600' : 'bg-[#00C471]')}>
        {year}
      </span>
      <span className="text-sm font-extrabold text-slate-900 dark:text-white py-1.5 leading-none">
        {(MONTHS[(month || 1) - 1] || '').slice(0, 3)}
      </span>
    </div>
  );
}

/** "Showing 21–40 of 73" + Prev/Next. Hidden when everything fits on one page. */
export function Pager({ page, limit, total, onPage }) {
  const totalPages = Math.max(1, Math.ceil((total || 0) / limit));
  if (!total || totalPages <= 1) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const btn =
    'h-8 px-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
      <span className="tabular-nums">
        Showing <b className="text-slate-800 dark:text-slate-200">{from}–{to}</b> of <b className="text-slate-800 dark:text-slate-200">{total}</b>
      </span>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="w-3.5 h-3.5" /> Previous
        </button>
        <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
          {page} / {totalPages}
        </span>
        <button type="button" className={btn} disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
}
