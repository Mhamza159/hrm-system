/**
 * @file TimesheetWeeklyGrid.jsx
 * @description The week as a grid: one row per project task, one column per day, totals on both
 * edges. Each cell is one entry (one task, one day). Drafts and rejected entries open for editing;
 * submitted and approved entries are locked and open read-only.
 */

import React, { useMemo } from 'react';
import { Plus, Lock, CheckCircle2, AlertTriangle, Send, Pencil } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { cardCls } from '../../../components/common/kit.jsx';
import { weekDays, isoDay, dayName, dayNum, r2, ENTRY_STATUS, todayIso as getTodayIso } from './timesheetParts.jsx';

const idOf = (v) => (v && typeof v === 'object' ? v._id : v) || '';

const CELL = {
  draft: { icon: Pencil, cls: 'border-slate-200 bg-white text-slate-800 hover:border-[#00C471] dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-100' },
  rejected: { icon: AlertTriangle, cls: 'border-rose-300 bg-rose-50 text-rose-800 hover:border-rose-500 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200' },
  submitted: { icon: Send, cls: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200' },
  approved: { icon: CheckCircle2, cls: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200' }
};

/**
 * @param monday       Date, Monday 00:00 UTC of the week shown
 * @param entries      this week's entries (projectId and taskId populated)
 * @param canLog       timesheet.log: empty cells become "add" buttons only with it
 * @param onOpenEntry  (entry) => void
 * @param onAdd        ({ projectId, taskId, date }) => void
 */
export const TimesheetWeeklyGrid = ({ monday, entries = [], canLog, onOpenEntry, onAdd }) => {
  const days = weekDays(monday);
  const todayIso = getTodayIso();

  const rows = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const key = `${idOf(e.projectId)}|${idOf(e.taskId)}`;
      if (!map.has(key)) map.set(key, { key, project: e.projectId, task: e.taskId, byDay: {}, total: 0 });
      const row = map.get(key);
      row.byDay[isoDay(e.date)] = e;
      row.total = r2(row.total + e.hours);
    }
    return [...map.values()].sort((a, b) => String(a.project?.code || '').localeCompare(String(b.project?.code || '')) || String(a.task?.taskCode || '').localeCompare(String(b.task?.taskCode || '')));
  }, [entries]);

  const dayTotals = days.map((d) => r2(entries.filter((e) => isoDay(e.date) === isoDay(d)).reduce((s, e) => s + e.hours, 0)));
  const weekTotal = r2(dayTotals.reduce((a, b) => a + b, 0));

  return (
    <section className={cn(cardCls, 'overflow-hidden')}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-xs">
          <caption className="sr-only">Hours by task and day</caption>
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-[#1A3125] dark:bg-[#0E1A14] dark:text-slate-400">
              <th scope="col" className="px-4 py-2.5 text-left font-semibold">Project and task</th>
              {days.map((d) => {
                const iso = isoDay(d);
                const weekend = [0, 6].includes(d.getUTCDay());
                const future = iso > todayIso;
                return (
                  <th key={iso} scope="col" title={future ? 'Future day: time can be logged once the day starts' : undefined} className={cn('w-[84px] px-1.5 py-2.5 text-center font-semibold', (weekend || future) && 'text-slate-400 dark:text-slate-500', future && 'opacity-60')}>
                    <span className={cn('block', iso === todayIso && 'text-[#00C471]')}>{dayName(d)}</span>
                    <span className="block font-normal tabular-nums">{dayNum(d)}</span>
                  </th>
                );
              })}
              <th scope="col" className="w-[72px] px-3 py-2.5 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="max-w-[260px] px-4 py-2 text-left font-normal">
                  <span className="block truncate font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{row.project?.code || 'Project'}</span>
                  <span className="block truncate text-slate-800 dark:text-slate-100" title={row.task?.title}>
                    {row.task ? (
                      <>
                        {row.task.taskCode && <span className="text-slate-400">{row.task.taskCode} · </span>}
                        {row.task.title}
                      </>
                    ) : (
                      <span className="text-slate-400">No task</span>
                    )}
                  </span>
                </th>
                {days.map((d) => {
                  const iso = isoDay(d);
                  const e = row.byDay[iso];
                  if (!e) {
                    return (
                      <td key={iso} className="px-1.5 py-2 text-center">
                        {canLog && row.task && iso <= todayIso ? (
                          <button
                            type="button"
                            onClick={() => onAdd({ projectId: idOf(row.project), taskId: idOf(row.task), date: iso })}
                            aria-label={`Log time for ${row.task.title} on ${dayName(d)} ${dayNum(d)}`}
                            className="mx-auto grid h-9 w-full place-items-center rounded-lg border border-dashed border-transparent text-slate-300 transition-colors hover:border-slate-300 hover:text-slate-500 dark:text-slate-600 dark:hover:border-[#24402F] dark:hover:text-slate-300 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                        )}
                      </td>
                    );
                  }
                  const meta = CELL[e.status] || CELL.draft;
                  const Icon = meta.icon;
                  const locked = e.status === 'submitted' || e.status === 'approved';
                  return (
                    <td key={iso} className="px-1.5 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenEntry(e)}
                        title={`${ENTRY_STATUS[e.status]?.label}${e.status === 'rejected' && e.rejectionReason ? `: ${e.rejectionReason}` : ''} · ${e.taskDescription}`}
                        className={cn('flex h-9 w-full items-center justify-center gap-1 rounded-lg border px-1 font-semibold tabular-nums transition-colors cursor-pointer', meta.cls)}
                      >
                        {e.hours}h
                        {locked ? <Lock className="h-3 w-3 opacity-70" aria-hidden="true" /> : <Icon className="h-3 w-3 opacity-70" aria-hidden="true" />}
                        <span className="sr-only">{ENTRY_STATUS[e.status]?.label}{e.isBillable ? '' : ', non-billable'}</span>
                      </button>
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{row.total}h</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50/70 font-semibold dark:border-[#1A3125] dark:bg-[#0E1A14]">
              <th scope="row" className="px-4 py-2.5 text-left text-slate-600 dark:text-slate-300">Day total</th>
              {dayTotals.map((t, i) => (
                <td key={i} className={cn('px-1.5 py-2.5 text-center tabular-nums', t > 24 ? 'text-rose-600 dark:text-rose-400' : t === 0 ? 'text-slate-300 dark:text-slate-600' : 'text-slate-900 dark:text-white')}>
                  {t ? `${t}h` : '0'}
                </td>
              ))}
              <td className="px-3 py-2.5 text-right tabular-nums text-slate-900 dark:text-white">{weekTotal}h</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
        <li className="flex items-center gap-1"><Pencil className="h-3 w-3" /> Draft, editable</li>
        <li className="flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-rose-500" /> Rejected, fix and resubmit</li>
        <li className="flex items-center gap-1"><Lock className="h-3 w-3 text-sky-500" /> Submitted, locked</li>
        <li className="flex items-center gap-1"><Lock className="h-3 w-3 text-emerald-500" /> Approved, locked</li>
      </ul>
    </section>
  );
};
