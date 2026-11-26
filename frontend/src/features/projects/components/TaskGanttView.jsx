/**
 * @file TaskGanttView.jsx
 * @description Interactive Timeline Gantt Chart View for Tasks and Milestones.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-09)
 * - Zero Dependencies: Native CSS Grid / Flexbox calculations (Ponytail ladder)
 * - Features: Horizontal timeline, completion gradient fills, today indicator, hover cards.
 */

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GanttChart,
  Calendar,
  Clock,
  AlertCircle,
  Users
} from 'lucide-react';

export const TaskGanttView = ({
  tasks = [],
  onSelectTask
}) => {
  const [currentDate, setCurrentDate] = useState(new Date());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month, daysInMonth, 23, 59, 59);

  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const isCurrentMonthActive =
    new Date().getMonth() === month && new Date().getFullYear() === year;
  const todayDayNumber = new Date().getDate();

  const monthLabel = currentDate.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  // Calculate task bar positioning within current month
  const getTaskBarSpan = (task) => {
    let start = task.startDate ? new Date(task.startDate) : null;
    let end = task.dueDate ? new Date(task.dueDate) : null;

    if (!start && !end) {
      start = task.createdAt ? new Date(task.createdAt) : new Date(year, month, 1);
      end = new Date(start.getTime() + 3 * 86400000);
    } else if (!start && end) {
      start = new Date(end.getTime() - 2 * 86400000);
    } else if (start && !end) {
      end = new Date(start.getTime() + 2 * 86400000);
    }

    // Clamp within current month
    const effectiveStart = start < monthStart ? 1 : start.getMonth() === month ? start.getDate() : 1;
    const effectiveEnd = end > monthEnd ? daysInMonth : end.getMonth() === month ? end.getDate() : daysInMonth;

    const isVisibleInMonth =
      !(end < monthStart || start > monthEnd);

    return {
      isVisible: isVisibleInMonth,
      startDay: Math.max(1, Math.min(daysInMonth, effectiveStart)),
      endDay: Math.max(1, Math.min(daysInMonth, effectiveEnd)),
      rawStart: start,
      rawEnd: end
    };
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return 'from-emerald-600 to-teal-500 border-emerald-500/50';
      case 'in_progress':
        return 'from-blue-600 to-cyan-500 border-blue-500/50';
      case 'in_review':
        return 'from-amber-500 to-emerald-500 border-amber-500/50';
      case 'blocked':
        return 'from-rose-600 to-red-500 border-rose-500/50';
      default:
        return 'from-slate-600 to-slate-500 border-slate-500/50';
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <GanttChart className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">{monthLabel}</h2>
            <p className="text-xs text-muted-foreground">
              Horizontal timeline & delivery schedule view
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

      {/* Gantt Chart Matrix Container */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="flex overflow-x-auto min-w-full">
          {/* Left Fixed Task Info Column */}
          <div className="w-80 shrink-0 border-r border-border bg-muted/20">
            <div className="h-11 px-4 border-b border-border flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40">
              <span>Task & Assignee</span>
              <span>Progress</span>
            </div>
            <div className="divide-y divide-border/60">
              {tasks.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No tasks to display
                </div>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t._id}
                    onClick={() => onSelectTask(t._id)}
                    className="h-14 px-4 flex items-center justify-between gap-2 hover:bg-muted/40 transition-colors cursor-pointer group"
                  >
                    <div className="truncate min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          {t.taskCode}
                        </span>
                        <span className="text-xs font-medium text-foreground truncate group-hover:text-emerald-500 transition-colors">
                          {t.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {t.projectId?.name || 'Unassigned'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-semibold font-mono text-foreground">
                        {t.progress || 0}%
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Timeline Grid */}
          <div className="flex-1 min-w-[700px] overflow-x-auto">
            {/* Timeline Days Header */}
            <div
              className="h-11 border-b border-border grid bg-muted/30 text-center"
              style={{
                gridTemplateColumns: `repeat(${daysInMonth}, minmax(32px, 1fr))`
              }}
            >
              {daysArray.map((day) => {
                const isTodayDay = isCurrentMonthActive && day === todayDayNumber;
                return (
                  <div
                    key={day}
                    className={`border-r border-border/40 flex flex-col items-center justify-center text-[11px] font-mono ${
                      isTodayDay
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold'
                        : 'text-muted-foreground'
                    }`}
                  >
                    <span>{day}</span>
                  </div>
                );
              })}
            </div>

            {/* Task Bar Rows */}
            <div className="divide-y divide-border/60 relative">
              {tasks.map((t) => {
                const { isVisible, startDay, endDay, rawStart, rawEnd } = getTaskBarSpan(t);
                const colSpan = Math.max(1, endDay - startDay + 1);

                return (
                  <div
                    key={t._id}
                    onClick={() => onSelectTask(t._id)}
                    className="h-14 grid items-center relative hover:bg-muted/30 transition-colors cursor-pointer group"
                    style={{
                      gridTemplateColumns: `repeat(${daysInMonth}, minmax(32px, 1fr))`
                    }}
                  >
                    {/* Vertical background day column dividers */}
                    {daysArray.map((day) => {
                      const isTodayCol = isCurrentMonthActive && day === todayDayNumber;
                      return (
                        <div
                          key={day}
                          className={`h-full border-r border-border/20 ${
                            isTodayCol ? 'bg-emerald-500/5' : ''
                          }`}
                        />
                      );
                    })}

                    {/* Horizontal Task Schedule Bar */}
                    {isVisible && (
                      <div
                        className="absolute h-7 rounded-lg shadow-xs px-2 flex items-center justify-between text-white text-[11px] font-medium border overflow-hidden transition-all group-hover:scale-[1.01] group-hover:shadow-md"
                        style={{
                          left: `calc(${(startDay - 1) / daysInMonth * 100}% + 2px)`,
                          width: `calc(${colSpan / daysInMonth * 100}% - 4px)`,
                          zIndex: 10
                        }}
                      >
                        {/* Background Gradient */}
                        <div
                          className={`absolute inset-0 bg-gradient-to-r ${getStatusColor(
                            t.status
                          )} opacity-90`}
                        />

                        {/* Progress Fill Bar */}
                        <div
                          className="absolute inset-y-0 left-0 bg-white/20 border-r border-white/40 transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, t.progress || 0))}%` }}
                        />

                        {/* Content text inside bar */}
                        <div className="relative z-10 flex items-center gap-1.5 truncate">
                          <span className="font-mono text-[10px] font-bold opacity-90">
                            {t.taskCode}
                          </span>
                          <span className="truncate">{t.title}</span>
                        </div>

                        <span className="relative z-10 text-[10px] font-mono shrink-0 pl-1">
                          {t.progress || 0}%
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TaskGanttView;
