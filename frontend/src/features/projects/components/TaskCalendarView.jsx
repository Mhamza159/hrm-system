/**
 * @file TaskCalendarView.jsx
 * @description Month calendar of tasks (Monday first). A task shows on every day from its start
 * to its due date; overdue tasks are marked. Clicking a day lists its tasks.
 */

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { btn, cardCls } from '../../../components/common/kit.jsx';
import { TaskCalendarDayModal } from './TaskCalendarDayModal.jsx';
import { STATUS_DOT, isOverdue } from './tasksParts.jsx';

// Local calendar day as YYYY-MM-DD (toISOString would shift it to UTC)
const localYMD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Task dates are stored as dates, so read them in UTC
const taskYMD = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);

export const TaskCalendarView = ({ tasks = [], onSelectTask }) => {
  const [cursor, setCursor] = useState(() => new Date());
  const [day, setDay] = useState(null); // { date, tasks }

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: lead + days > 35 ? 42 : 35 }, (_, i) => new Date(year, month, i - lead + 1));
  const todayYMD = localYMD(new Date());

  const tasksOn = (date) => {
    const ymd = localYMD(date);
    return tasks.filter((t) => {
      const s = taskYMD(t.startDate);
      const d = taskYMD(t.dueDate);
      if (!s && !d) return false;
      return ymd === s || ymd === d || (s && d && ymd >= s && ymd <= d);
    });
  };
  const scheduled = tasks.filter((t) => t.startDate || t.dueDate).length;

  return (
    <div className={`${cardCls} overflow-hidden`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-[#1A3125]">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {scheduled} of {tasks.length} tasks have dates
        </span>
        <span className="flex-1" />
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

      <div className="overflow-x-auto">
        <div className="min-w-[700px]">
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 py-2 text-center text-[11px] font-semibold text-slate-500 dark:border-[#1A3125] dark:bg-[#0E1A14] dark:text-slate-400">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((date) => {
              const list = tasksOn(date);
              const inMonth = date.getMonth() === month;
              const isToday = localYMD(date) === todayYMD;
              return (
                <button
                  type="button"
                  key={date.getTime()}
                  onClick={() => setDay({ date, tasks: list })}
                  aria-label={`${date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, ${list.length} tasks`}
                  className={`flex min-h-[108px] flex-col gap-1 border-b border-r border-slate-100 p-1.5 text-left transition-colors dark:border-[#1A3125] cursor-pointer ${
                    inMonth ? 'bg-white hover:bg-slate-50 dark:bg-[#111D17] dark:hover:bg-[#13221B]' : 'bg-slate-50/60 dark:bg-[#0E1A14]'
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full text-xs tabular-nums ${
                      isToday ? 'bg-[#00C471] font-bold text-white' : inMonth ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {date.getDate()}
                  </span>
                  {list.slice(0, 3).map((t) => (
                    <span
                      key={t._id}
                      role="link"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTask(t._id);
                      }}
                      className={`flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] ${
                        isOverdue(t) ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#1A3125] dark:text-slate-200 dark:hover:bg-[#24402F]'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[t.status] || STATUS_DOT.todo}`} aria-hidden="true" />
                      <span className="truncate">{t.title}</span>
                    </span>
                  ))}
                  {list.length > 3 && <span className="px-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">+{list.length - 3} more</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <TaskCalendarDayModal isOpen={Boolean(day)} date={day?.date} tasks={day?.tasks || []} onClose={() => setDay(null)} onSelectTask={onSelectTask} />
    </div>
  );
};

export default TaskCalendarView;
