/**
 * @file SalaryHistoryModal.jsx
 * @description An employee's current salary (full breakdown + statutory flags) and every earlier
 * structure with the change from the one before it, who revised it and why.
 */

import React, { useEffect } from 'react';
import { X, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useGetEmployeeSalaryStructureQuery } from '../payrollApi.js';
import { formatPkr } from './PayrollParts.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { cn } from '../../../lib/utils.js';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const PARTS = [
  ['basicSalary', 'Basic'],
  ['houseRentAllowance', 'House rent'],
  ['medicalAllowance', 'Medical'],
  ['conveyanceAllowance', 'Conveyance'],
  ['otherAllowances', 'Other']
];

export function StatutoryChips({ s }) {
  const chips = [];
  if (s?.eobiEnabled) chips.push('EOBI');
  if (s?.pessiEnabled) chips.push('PESSI');
  if (s?.providentFundEnabled) chips.push(`PF ${s.providentFundRate || 0}%`);
  if (!chips.length) return <span className="text-xs text-slate-400">None</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {chips.map((c) => (
        <span key={c} className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
          {c}
        </span>
      ))}
    </div>
  );
}

function Delta({ from, to }) {
  if (!from) return null;
  const diff = (to || 0) - from;
  const pct = ((diff / from) * 100).toFixed(1);
  const Icon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums',
        diff > 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : diff < 0 ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-slate-100 text-slate-500'
      )}
    >
      <Icon className="w-3 h-3" />
      {diff > 0 ? '+' : ''}
      {pct}%
    </span>
  );
}

export function SalaryHistoryModal({ employeeId, onClose }) {
  const { currentData, isFetching, isError, error } = useGetEmployeeSalaryStructureQuery(employeeId, { skip: !employeeId });
  const data = currentData?.data;

  useEffect(() => {
    if (!employeeId) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [employeeId, onClose]);

  if (!employeeId) return null;
  const current = data?.current;
  // Oldest → newest so each entry can be compared with the one after it
  const timeline = [...(data?.history || [])].sort((a, b) => new Date(a.effectiveFrom) - new Date(b.effectiveFrom));

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="salary-history-title" onClick={onClose} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <PersonAvatar name={data?.employee?.name} size="md" />
            <div className="min-w-0">
              <h2 id="salary-history-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
                {data?.employee?.name || 'Salary history'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {[data?.employee?.employeeCode, data?.employee?.designation, data?.employee?.department].filter(Boolean).join(' · ') || ' '}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {isFetching && !data ? (
            <ScreenSkeleton variant="cards" />
          ) : isError ? (
            <p className="text-sm text-rose-600">{error?.data?.message || 'Could not load this salary history.'}</p>
          ) : (
            <>
              {data?.upcoming && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
                  Changes to <b className="tabular-nums">{formatPkr(data.upcoming.grossSalary)}</b> a month from {fmtDate(data.upcoming.effectiveFrom)}
                  {data.upcoming.revisionReason ? ` — ${data.upcoming.revisionReason}` : ''}. Until then payroll pays the current salary below.
                </p>
              )}
              <section>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white mb-2">Current salary</h3>
                {current ? (
                  <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/30 dark:to-slate-900 p-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Gross per month</p>
                        <p className="text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">{formatPkr(current.grossSalary)}</p>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Since {fmtDate(current.effectiveFrom)}</p>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {PARTS.map(([key, name]) => (
                        <div key={key}>
                          <dt className="text-[11px] text-slate-500 dark:text-slate-400">{name}</dt>
                          <dd className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-200">{formatPkr(current[key])}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="mt-4 pt-3 border-t border-emerald-200/70 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">Statutory deductions</span>
                      <StatutoryChips s={current} />
                    </div>
                    {current.revisionReason && <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">Reason: {current.revisionReason}</p>}
                  </div>
                ) : (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800/60 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
                    No active salary. Payroll skips this employee until one is assigned.
                  </p>
                )}
              </section>

              <section>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white mb-2">Earlier salaries ({timeline.length})</h3>
                {timeline.length === 0 ? (
                  <p className="text-xs text-slate-500">This is the first salary on record. Revisions will appear here.</p>
                ) : (
                  <ol className="relative border-l-2 border-slate-200 dark:border-slate-700 ml-2 space-y-4">
                    {[...timeline].reverse().map((h, i, arr) => {
                      const older = arr[i + 1];
                      return (
                        <li key={h._id} className="pl-5 relative">
                          <span className="absolute -left-[7px] top-2 w-3 h-3 rounded-full bg-slate-300 dark:bg-slate-600 border-2 border-white dark:border-slate-900" />
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">{formatPkr(h.grossSalary)}</span>
                              <span className="flex items-center gap-2 text-[11px] text-slate-500">
                                {older && <Delta from={older.grossSalary} to={h.grossSalary} />}
                                From {fmtDate(h.effectiveFrom)}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                              Basic {formatPkr(h.basicSalary)} · Allowances {formatPkr((h.grossSalary || 0) - (h.basicSalary || 0))}
                            </p>
                            {h.revisionReason && <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">“{h.revisionReason}”</p>}
                            {h.revisedBy && <p className="mt-1 text-[11px] text-slate-400">Set by {h.revisedBy.name || h.revisedBy.email}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
        <footer className="flex justify-end px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer">
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}

export default SalaryHistoryModal;
