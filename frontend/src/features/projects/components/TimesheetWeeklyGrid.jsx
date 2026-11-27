/**
 * @file TimesheetWeeklyGrid.jsx
 * @description High-density Monday to Sunday timesheet grid with live day totals, dynamic task attribution,
 * 24h daily cap enforcement, and Elvara Emerald craft standards.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.3)
 * - Design System: Elvara Emerald (#00C471, rounded-2xl, hairline borders, tabular figures)
 */

import React, { useState, useEffect } from "react";
import {
  Clock,
  Plus,
  Trash2,
  CheckCircle2,
  Lock,
  AlertCircle,
  Loader2,
  CheckSquare,
  Layers,
  Sparkles,
} from "lucide-react";
import {
  useLogTimeEntryMutation,
  useDeleteTimesheetMutation,
} from "../projectsApi.js";
import { useGetTasksQuery } from "../tasksApi.js";
import { toast } from "sonner";

const DAYS_OF_WEEK = [
  { key: 0, label: "Mon", full: "Monday" },
  { key: 1, label: "Tue", full: "Tuesday" },
  { key: 2, label: "Wed", full: "Wednesday" },
  { key: 3, label: "Thu", full: "Thursday" },
  { key: 4, label: "Fri", full: "Friday" },
  { key: 5, label: "Sat", full: "Saturday" },
  { key: 6, label: "Sun", full: "Sunday" },
];

export const TimesheetWeeklyGrid = ({
  weekStartDate,
  entries = [],
  assignedProjects = [],
  refetch,
}) => {
  const [logTime, { isLoading: isLogging }] = useLogTimeEntryMutation();
  const [deleteTimesheet] = useDeleteTimesheetMutation();

  // Form state for adding an entry
  const [selectedProjectId, setSelectedProjectId] = useState(
    assignedProjects[0]?._id || "",
  );
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [selectedDayOffset, setSelectedDayOffset] = useState(0); // 0 (Mon) to 6 (Sun)
  const [hoursInput, setHoursInput] = useState("8.0");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [isBillableInput, setIsBillableInput] = useState(true);

  // Fetch active tasks for selected project
  const { data: tasksRes, isFetching: isTasksFetching } = useGetTasksQuery(
    { projectId: selectedProjectId, limit: 100 },
    { skip: !selectedProjectId },
  );
  const projectTasks = tasksRes?.data || [];

  // Reset selected task if project changes
  useEffect(() => {
    setSelectedTaskId("");
  }, [selectedProjectId]);

  const startMonday = new Date(weekStartDate);

  // Compute daily totals across entries
  const dayTotals = [0, 1, 2, 3, 4, 5, 6].map((offset) => {
    const targetDate = new Date(
      startMonday.getTime() + offset * 24 * 60 * 60 * 1000,
    );
    const dateStr = targetDate.toISOString().slice(0, 10);
    const dayEntries = entries.filter(
      (e) => new Date(e.date).toISOString().slice(0, 10) === dateStr,
    );
    const total = dayEntries.reduce((sum, e) => sum + e.hours, 0);
    return {
      offset,
      dateStr,
      total: Math.round(total * 100) / 100,
      entries: dayEntries,
    };
  });

  const weeklyGrandTotal = dayTotals.reduce((sum, d) => sum + d.total, 0);

  const handleAddEntry = async (e) => {
    e.preventDefault();
    if (!selectedProjectId) {
      toast.error("Please select an assigned project");
      return;
    }
    const hours = parseFloat(hoursInput);
    if (isNaN(hours) || hours < 0.25 || hours > 24.0) {
      toast.error("Logged hours must be between 0.25h and 24.0h");
      return;
    }
    if (!descriptionInput.trim() || descriptionInput.trim().length < 3) {
      toast.error("Please enter a task description (min 3 characters)");
      return;
    }

    const currentDayTotal = dayTotals[selectedDayOffset]?.total || 0;
    if (currentDayTotal + hours > 24.0) {
      toast.error(
        `Daily hours cannot exceed 24.0h. Current day has ${currentDayTotal}h logged.`,
      );
      return;
    }

    const targetDate = new Date(
      startMonday.getTime() + selectedDayOffset * 24 * 60 * 60 * 1000,
    );
    const dateStr = targetDate.toISOString().slice(0, 10);

    try {
      await logTime({
        projectId: selectedProjectId,
        taskId: selectedTaskId || undefined,
        date: dateStr,
        hours,
        taskDescription: descriptionInput.trim(),
        isBillable: isBillableInput,
      }).unwrap();

      toast.success("Time entry logged successfully");
      setDescriptionInput("");
      if (refetch) refetch();
    } catch (err) {
      toast.error(err?.data?.message || "Failed to log timesheet entry");
    }
  };

  const handleDelete = async (entryId, status) => {
    if (status === "approved") {
      toast.error("Approved timesheets are locked and cannot be deleted");
      return;
    }
    if (!window.confirm("Delete this timesheet entry?")) return;
    try {
      await deleteTimesheet(entryId).unwrap();
      toast.success("Entry removed");
      if (refetch) refetch();
    } catch (err) {
      toast.error(err?.data?.message || "Failed to delete entry");
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Entry Bar (Elvara Emerald Card) */}
      <form
        onSubmit={handleAddEntry}
        className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Log Timesheet Work Duration
              </h3>
              <p className="text-[11px] text-slate-400">
                Link work directly to project tasks or general project hours
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-medium text-slate-400 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700">
            Daily Cap: 24.0h
          </span>
        </div>

        {/* Inputs Matrix */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Project Selector */}
          <div className="sm:col-span-5 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assigned Project *
            </label>
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              <option value="">Select Assigned Project...</option>
              {assignedProjects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.code} - {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Dynamic Task Selector */}
          <div className="sm:col-span-4 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <CheckSquare className="w-3 h-3 text-emerald-500" />
              Project Task (Optional)
            </label>
            <select
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              disabled={!selectedProjectId || isTasksFetching}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition disabled:opacity-50"
            >
              <option value="">General Project Work (No Task)</option>
              {projectTasks.map((t) => (
                <option key={t._id} value={t._id}>
                  [{t.code || "TASK"}] {t.title}
                </option>
              ))}
            </select>
          </div>

          {/* Day Offset */}
          <div className="sm:col-span-3 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Workday *
            </label>
            <select
              value={selectedDayOffset}
              onChange={(e) =>
                setSelectedDayOffset(parseInt(e.target.value, 10))
              }
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              {DAYS_OF_WEEK.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label} (
                  {new Date(startMonday.getTime() + d.key * 24 * 60 * 60 * 1000)
                    .toISOString()
                    .slice(5, 10)}
                  )
                </option>
              ))}
            </select>
          </div>

          {/* Duration Input */}
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Duration (Hours) *
            </label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              max="24.0"
              placeholder="8.0"
              value={hoursInput}
              onChange={(e) => setHoursInput(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Description & Billable */}
          <div className="sm:col-span-8 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Work Activity Summary *
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBillableInput}
                  onChange={(e) => setIsBillableInput(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Billable
                </span>
              </label>
            </div>
            <input
              type="text"
              placeholder="Detailed description of accomplishments and activities..."
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Submit Button */}
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={isLogging}
              className="w-full h-[38px] flex items-center justify-center gap-1.5 px-4 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {isLogging ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Log Time
            </button>
          </div>
        </div>
      </form>

      {/* Monday - Sunday 7-Day Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
        {dayTotals.map((day) => {
          const isOverCap = day.total > 24.0;
          const isStandard = day.total >= 8.0 && day.total <= 8.5;
          const isOvertime = day.total > 8.5 && day.total <= 24.0;
          const isUnder = day.total > 0 && day.total < 8.0;

          return (
            <div
              key={day.offset}
              className={`flex flex-col rounded-2xl border p-3.5 transition-all ${
                isOverCap
                  ? "border-rose-400 bg-rose-50/50 dark:bg-rose-950/20 dark:border-rose-800"
                  : day.total > 0
                    ? "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs"
                    : "border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-950/30"
              }`}
            >
              {/* Day Header */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 mb-2">
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    {DAYS_OF_WEEK[day.offset].full}
                  </span>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {day.dateStr.slice(5)}
                  </div>
                </div>

                {/* Capacity Pill */}
                <div
                  className={`text-xs font-bold font-mono px-2 py-0.5 rounded-full ${
                    day.total === 0
                      ? "bg-slate-100 dark:bg-slate-800 text-slate-400"
                      : isOverCap
                        ? "bg-rose-500 text-white"
                        : isStandard
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                          : isOvertime
                            ? "bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                  }`}
                  title={
                    isOverCap
                      ? "Daily 24h cap exceeded!"
                      : isStandard
                        ? "Standard 8h full day"
                        : isOvertime
                          ? "Overtime hours"
                          : day.total > 0
                            ? "Under capacity"
                            : "No time logged"
                  }
                >
                  {day.total.toFixed(1)}h
                </div>
              </div>

              {/* Entries for this calendar day */}
              <div className="space-y-2 flex-1 min-h-[140px]">
                {day.entries.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[11px] text-slate-400/60 italic">
                    No time logged
                  </div>
                ) : (
                  day.entries.map((entry) => (
                    <div
                      key={entry._id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 text-xs space-y-1.5 relative group shadow-2xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400 font-mono text-[11px] truncate max-w-[85px]">
                          {entry.projectId?.code || "PRJ"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">
                            {entry.hours}h
                          </span>
                          {entry.status === "approved" ? (
                            <span title="Approved and Locked">
                              <Lock className="h-3 w-3 text-emerald-600" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleDelete(entry._id, entry.status)
                              }
                              className="text-slate-400 hover:text-rose-500 transition opacity-0 group-hover:opacity-100 cursor-pointer"
                              title="Delete entry"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Linked Task Attribution */}
                      {entry.taskId && (
                        <div
                          className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 truncate"
                          title={`Task: ${entry.taskId.code || ""} ${entry.taskId.title || ""}`}
                        >
                          <CheckSquare className="w-2.5 h-2.5 shrink-0 text-emerald-500" />
                          <span className="truncate">
                            {entry.taskId.code ? `[${entry.taskId.code}] ` : ""}
                            {entry.taskId.title || "Assigned Task"}
                          </span>
                        </div>
                      )}

                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {entry.taskDescription}
                      </p>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                        <span
                          className={
                            entry.isBillable
                              ? "text-emerald-600 dark:text-emerald-400 font-medium"
                              : "text-slate-400"
                          }
                        >
                          {entry.isBillable ? "Billable" : "Internal"}
                        </span>
                        <span
                          className={`capitalize px-1.5 py-0.5 rounded-full font-semibold ${
                            entry.status === "approved"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : entry.status === "submitted"
                                ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                                : entry.status === "rejected"
                                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                          }`}
                        >
                          {entry.status}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Week Summary Banner */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Weekly Grand Total:{" "}
              <span className="text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                {weeklyGrandTotal.toFixed(2)} Hours
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Standard workweek expectation: 40.0 hours
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pacing:{" "}
            {weeklyGrandTotal >= 40.0
              ? "✅ Target Met"
              : `${(40.0 - weeklyGrandTotal).toFixed(1)}h remaining`}
          </span>
        </div>
      </div>
    </div>
  );
};
