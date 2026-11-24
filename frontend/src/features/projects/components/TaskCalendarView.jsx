/**
 * @file TaskCalendarView.jsx
 * @description Monthly calendar view with task schedule mapping, day inspections, and status pills.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, responsive day cells.
 */

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  AlertCircle
} from 'lucide-react';
import { TaskCalendarDayModal } from './TaskCalendarDayModal.jsx';

export const TaskCalendarView = ({
  tasks = [],
  onSelectTask
}) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDayModal, setSelectedDayModal] = useState({ isOpen: false, date: null, tasks: [] });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Navigation handlers
  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Calendar calculations (Mon - Sun standard grid)
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const daysInMonth = lastDayOfMonth.getDate();

  // Day of week: 0 = Sun, 1 = Mon, ..., 6 = Sat -> convert to Monday=0, Sunday=6
  const startingDayIndex = (firstDayOfMonth.getDay() + 6) % 7;

  // Previous month padding days
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  const prevMonthDays = [];
  for (let i = startingDayIndex - 1; i >= 0; i--) {
    prevMonthDays.push({
      day: prevMonthLastDay - i,
      date: new Date(year, month - 1, prevMonthLastDay - i),
      isCurrentMonth: false
    });
  }

  // Current month days
  const currentMonthDays = [];
  for (let i = 1; i <= daysInMonth; i++) {
    currentMonthDays.push({
      day: i,
      date: new Date(year, month, i),
      isCurrentMonth: true
    });
  }

  // Next month padding days to fill 35 or 42 slots
  const totalDaysSoFar = prevMonthDays.length + currentMonthDays.length;
  const totalCells = totalDaysSoFar > 35 ? 42 : 35;
  const nextMonthDays = [];
  for (let i = 1; i <= totalCells - totalDaysSoFar; i++) {
    nextMonthDays.push({
      day: i,
      date: new Date(year, month + 1, i),
      isCurrentMonth: false
    });
  }

  const allCells = [...prevMonthDays, ...currentMonthDays, ...nextMonthDays];

  // Map tasks to a specific day
  const getTasksForDate = (cellDate) => {
    const targetYMD = cellDate.toISOString().slice(0, 10);

    return tasks.filter((t) => {
      if (!t.dueDate && !t.startDate) return false;
      const dueYMD = t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : null;
      const startYMD = t.startDate ? new Date(t.startDate).toISOString().slice(0, 10) : null;

      if (dueYMD === targetYMD) return true;
      if (startYMD === targetYMD) return true;
      if (startYMD && dueYMD && targetYMD >= startYMD && targetYMD <= dueYMD) return true;
      return false;
    });
  };

  const isToday = (d) => {
    const today = new Date();
    return (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    );
  };

  const getStatusDot = (status) => {
    switch (status) {
      case 'completed':
        return 'bg-emerald-500';
      case 'in_progress':
        return 'bg-blue-500';
      case 'in_review':
        return 'bg-purple-500';
      case 'blocked':
        return 'bg-rose-500';
      default:
        return 'bg-slate-400';
    }
  };

  const monthLabel = currentDate.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  return (
    <div className="space-y-4">
      {/* Calendar Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CalendarIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">{monthLabel}</h2>
            <p className="text-xs text-muted-foreground">
              {tasks.length} total tasks scheduled across projects
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleToday}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted text-foreground transition"
          >
            Today
          </button>
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
            <button
              onClick={handlePrevMonth}
              title="Previous Month"
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={handleNextMonth}
              title="Next Month"
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Calendar Grid Container */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        {/* Day-of-week header */}
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground py-2.5">
          <div>Mon</div>
          <div>Tue</div>
          <div>Wed</div>
          <div>Thu</div>
          <div>Fri</div>
          <div>Sat</div>
          <div>Sun</div>
        </div>

        {/* Day Cells Grid */}
        <div className="grid grid-cols-7 divide-x divide-y divide-border/60">
          {allCells.map((cell, idx) => {
            const dayTasks = getTasksForDate(cell.date);
            const today = isToday(cell.date);

            return (
              <div
                key={idx}
                onClick={() => {
                  setSelectedDayModal({
                    isOpen: true,
                    date: cell.date,
                    tasks: dayTasks
                  });
                }}
                className={`min-h-[110px] p-2 flex flex-col justify-between transition-colors cursor-pointer group ${
                  cell.isCurrentMonth
                    ? 'bg-card hover:bg-muted/30'
                    : 'bg-muted/10 text-muted-foreground/50 hover:bg-muted/20'
                }`}
              >
                {/* Cell Header: Date Number & Badge */}
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className={`inline-flex items-center justify-center text-xs font-semibold rounded-full h-6 w-6 transition-colors ${
                      today
                        ? 'bg-emerald-600 text-white font-bold ring-2 ring-emerald-500/20'
                        : cell.isCurrentMonth
                        ? 'text-foreground'
                        : 'text-muted-foreground/50'
                    }`}
                  >
                    {cell.day}
                  </span>

                  {dayTasks.length > 0 && (
                    <span className="text-[10px] font-mono text-muted-foreground">
                      {dayTasks.length} task{dayTasks.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                {/* Task Pills */}
                <div className="space-y-1 flex-1 overflow-hidden">
                  {dayTasks.slice(0, 3).map((t) => (
                    <div
                      key={t._id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTask(t._id);
                      }}
                      className="px-1.5 py-0.5 rounded text-[11px] border border-border/80 bg-background/80 hover:border-emerald-500/50 hover:bg-background transition flex items-center gap-1.5 truncate group/task shadow-2xs"
                    >
                      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${getStatusDot(t.status)}`} />
                      <span className="font-mono text-[9px] font-bold text-muted-foreground shrink-0">
                        {t.taskCode}
                      </span>
                      <span className="truncate text-foreground group-hover/task:text-emerald-500 transition-colors">
                        {t.title}
                      </span>
                    </div>
                  ))}

                  {dayTasks.length > 3 && (
                    <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 pl-1 pt-0.5">
                      +{dayTasks.length - 3} more
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Centered Day Inspection Modal */}
      <TaskCalendarDayModal
        isOpen={selectedDayModal.isOpen}
        date={selectedDayModal.date}
        tasks={selectedDayModal.tasks}
        onClose={() => setSelectedDayModal({ isOpen: false, date: null, tasks: [] })}
        onSelectTask={onSelectTask}
      />
    </div>
  );
};

export default TaskCalendarView;
