/**
 * @file TaskGanttView.jsx
 * @description Month timeline of tasks: one bar per task from start to due date, coloured by
 * status, with checklist progress inside the bar and a today line. Tasks without dates are
 * listed under the chart instead of being drawn with guessed dates.
 */

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { btn, cardCls } from '../../../components/common/kit.jsx';
import { TASK_STATUS } from './projectParts.jsx';
import { STATUS_DOT, checklist, isOverdue } from './tasksParts.jsx';

// Task dates are stored as dates: read the calendar day in UTC, place it on a local-midnight grid
const dayOf = (v) => {
  const d = new Date(v);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

export const TaskGanttView = ({ tasks = [], onSelectTask }) => {
  const [cursor, setCursor] = useState(() => new Date());
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const days = new Date(year, month + 1, 0).getDate();
  const first = new Date(year, month, 1);
  const last = new Date(year, month, days);
  const now = new Date();
  const todayCol = now.getFullYear() === year && now.getMonth() === month ? now.getDate() : null;

  const dated = [];
  const undated = [];
  for (const t of tasks) {
    if (!t.startDate && !t.dueDate) {
      undated.push(t);
      continue;
    }
    const start = dayOf(t.startDate || t.dueDate);
    const end = dayOf(t.dueDate || t.startDate);
    if (end < first || start > last) continue;
    const from = start < first ? 1 : start.getDate();
    const to = end > last ? days : end.getDate();
    dated.push({ t, from, span: Math.max(1, to - from + 1) });
  }
  const cols = `repeat(${days}, minmax(28px, 1fr))`;

  return (
    <div className="space-y-3">
      <div className={`${cardCls} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-[#1A3125]">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">{dated.length} tasks in this month</span>
          <span className="flex-1" />
          <div className="hidden flex-wrap items-center gap-3 text-[11px] text-slate-500 md:flex dark:text-slate-400">
            {Object.entries(TASK_STATUS).map(([s, m]) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} aria-hidden="true" />
                {m.label}
              </span>
            ))}
          </div>
          <button type="button" className={btn.quiet + ' h-8'} onClick={() => setCursor(new Date())}>
            Today
          </button>
          <button type="button" aria-label="Previous month" className={btn.ghost} onClick={() => setCursor(new Date(year, month - 1, 1))}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Next month" className={btn.ghost} onClick={() => setCursor(new Date(year, month + 1, 1))}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {dated.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-slate-500 dark:text-slate-400">No dated tasks fall in this month. Try another month or add start and due dates to tasks.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[960px]">
              <div className="flex border-b border-slate-100 bg-slate-50/70 dark:border-[#1A3125] dark:bg-[#0E1A14]">
                <div className="sticky left-0 z-20 w-64 shrink-0 border-r border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-500 dark:border-[#1A3125] dark:bg-[#0E1A14] dark:text-slate-400">Task</div>
                <div className="grid flex-1" style={{ gridTemplateColumns: cols }}>
                  {Array.from({ length: days }, (_, i) => (
                    <div key={i} className={`py-2 text-center text-[11px] tabular-nums ${todayCol === i + 1 ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>
                      {i + 1}
                    </div>
                  ))}
                </div>
              </div>

              {dated.map(({ t, from, span }) => {
                const { done, total } = checklist(t);
                const late = isOverdue(t);
                return (
                  <div key={t._id} className="group flex border-b border-slate-100 last:border-b-0 dark:border-[#1A3125]">
                    <button
                      type="button"
                      onClick={() => onSelectTask(t._id)}
                      className="sticky left-0 z-10 w-64 shrink-0 border-r border-slate-100 bg-white px-4 py-2 text-left group-hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:group-hover:bg-[#13221B] cursor-pointer"
                    >
                      <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">{t.title}</span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {t.taskCode}
                        {t.projectId?.name ? ` · ${t.projectId.name}` : ''}
                      </span>
                    </button>
                    <div className="relative grid flex-1 items-center" style={{ gridTemplateColumns: cols }}>
                      {todayCol && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-[#00C471]/60" style={{ left: `${((todayCol - 0.5) / days) * 100}%` }} />}
                      <button
                        type="button"
                        onClick={() => onSelectTask(t._id)}
                        title={`${t.title} · ${TASK_STATUS[t.status]?.label || t.status}${total ? ` · checklist ${done}/${total}` : ''}`}
                        style={{ gridColumn: `${from} / span ${span}` }}
                        className={`relative mx-0.5 h-6 overflow-hidden rounded-md text-left cursor-pointer ${late ? 'ring-2 ring-rose-400 dark:ring-rose-500/70' : ''}`}
                      >
                        <span className={`absolute inset-0 opacity-25 ${STATUS_DOT[t.status] || STATUS_DOT.todo}`} aria-hidden="true" />
                        {total > 0 && <span className={`absolute inset-y-0 left-0 w-full origin-left opacity-80 ${STATUS_DOT[t.status] || STATUS_DOT.todo}`} style={{ transform: `scaleX(${done / total})` }} aria-hidden="true" />}
                        <span className="relative block truncate px-2 text-[11px] font-semibold leading-6 text-slate-800 dark:text-slate-100">{t.title}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {undated.length > 0 && (
        <div className={`${cardCls} px-4 py-3`}>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{undated.length} tasks have no dates and are not on the timeline</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {undated.slice(0, 20).map((t) => (
              <button key={t._id} type="button" onClick={() => onSelectTask(t._id)} className="max-w-[220px] truncate rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-200 dark:bg-[#1A3125] dark:text-slate-200 dark:hover:bg-[#24402F] cursor-pointer">
                {t.title}
              </button>
            ))}
            {undated.length > 20 && <span className="px-1 py-1 text-[11px] text-slate-400">+{undated.length - 20} more</span>}
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskGanttView;
