/**
 * @file TimesheetApprovalsPage.jsx
 * @description Manager review queue for inspecting, batch-approving, or rejecting submitted timesheets.
 * Supports weekly employee grouping, single-click batch approval, and detailed item inspection.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.4)
 * - Design System: Elvara Emerald Craft (#00C471, rounded-2xl, hairline borders, tabular figures)
 */

import React, { useState, useMemo } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  Briefcase,
  Users,
  Search,
  Filter,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Send,
  Loader2,
  LayoutGrid,
  Table as TableIcon,
  AlertTriangle,
  Building2,
  Layers,
  Sparkles
} from 'lucide-react';
import { useGetPendingTimesheetsQuery, useBatchDecideTimesheetsMutation } from '../projectsApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { TimesheetDecisionModal } from '../components/TimesheetDecisionModal.jsx';
import { toast } from 'sonner';

export const TimesheetApprovalsPage = () => {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('grouped'); // 'grouped' | 'table'
  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [selectedTimesheet, setSelectedTimesheet] = useState(null);
  const [isDecisionModalOpen, setIsDecisionModalOpen] = useState(false);

  // Batch rejection dialog state
  const [batchRejectTarget, setBatchRejectTarget] = useState(null); // { ids: [], label: '' }
  const [batchRejectionReason, setBatchRejectionReason] = useState('');
  const [isRejectDialogOpen, setIsRejectDialogOpen] = useState(false);

  // Selected entry IDs for bulk actions
  const [selectedIds, setSelectedIds] = useState(new Set());

  const { data: pendingRes, isLoading, isFetching, refetch } = useGetPendingTimesheetsQuery({
    limit: 200
  });

  const [batchDecide, { isLoading: isBatchDeciding }] = useBatchDecideTimesheetsMutation();

  const timesheets = pendingRes?.data || [];

  const filteredTimesheets = useMemo(() => {
    if (!search.trim()) return timesheets;
    const term = search.toLowerCase();
    return timesheets.filter((t) => {
      const empName = t.employeeId?.name?.toLowerCase() || '';
      const empCode = (t.employeeId?.employeeId || t.employeeId?.code || '').toLowerCase();
      const prjName = t.projectId?.name?.toLowerCase() || '';
      const prjCode = t.projectId?.code?.toLowerCase() || '';
      const taskCode = t.taskId?.code?.toLowerCase() || '';
      const taskTitle = t.taskId?.title?.toLowerCase() || '';
      const desc = t.taskDescription?.toLowerCase() || '';
      return (
        empName.includes(term) ||
        empCode.includes(term) ||
        prjName.includes(term) ||
        prjCode.includes(term) ||
        taskCode.includes(term) ||
        taskTitle.includes(term) ||
        desc.includes(term)
      );
    });
  }, [timesheets, search]);

  // Group by Employee + WeekNumber
  const weeklyGroups = useMemo(() => {
    const map = new Map();
    for (const t of filteredTimesheets) {
      const empId = t.employeeId?._id || 'unknown';
      const week = t.weekNumber || 'current';
      const key = `${empId}_${week}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          employee: t.employeeId,
          weekNumber: week,
          entries: [],
          totalHours: 0,
          billableHours: 0,
          ids: []
        });
      }
      const grp = map.get(key);
      grp.entries.push(t);
      grp.totalHours = Math.round((grp.totalHours + t.hours) * 100) / 100;
      if (t.isBillable) {
        grp.billableHours = Math.round((grp.billableHours + t.hours) * 100) / 100;
      }
      grp.ids.push(t._id);
    }
    return Array.from(map.values());
  }, [filteredTimesheets]);

  const totalPendingHours = filteredTimesheets.reduce((acc, t) => acc + t.hours, 0);
  const uniqueEmployeesCount = new Set(filteredTimesheets.map((t) => t.employeeId?._id).filter(Boolean)).size;

  const toggleGroupExpand = (key) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApproveGroup = async (group) => {
    try {
      await batchDecide({
        ids: group.ids,
        decision: 'approved'
      }).unwrap();
      toast.success(`Successfully approved ${group.entries.length} timesheets (${group.totalHours}h) for ${group.employee?.name || 'employee'}`);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to approve weekly timesheets');
    }
  };

  const handleOpenRejectGroup = (group) => {
    setBatchRejectTarget({
      ids: group.ids,
      label: `${group.employee?.name || 'Staff'} · ${group.weekNumber} (${group.totalHours}h)`
    });
    setBatchRejectionReason('');
    setIsRejectDialogOpen(true);
  };

  const handleConfirmBatchReject = async () => {
    if (!batchRejectionReason.trim() || batchRejectionReason.trim().length < 3) {
      toast.error('Rejection reason of at least 3 characters is mandatory');
      return;
    }
    try {
      await batchDecide({
        ids: batchRejectTarget.ids,
        decision: 'rejected',
        rejectionReason: batchRejectionReason.trim()
      }).unwrap();
      toast.success(`Timesheets rejected and returned for revisions`);
      setIsRejectDialogOpen(false);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to reject timesheets');
    }
  };

  const toggleSelectId = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchApproveSelected = async () => {
    if (selectedIds.size === 0) return;
    try {
      await batchDecide({
        ids: Array.from(selectedIds),
        decision: 'approved'
      }).unwrap();
      toast.success(`Successfully approved ${selectedIds.size} selected timesheet logs`);
      setSelectedIds(new Set());
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to approve selected timesheets');
    }
  };

  if (isLoading && !pendingRes) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <ScreenSkeleton variant="table" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <CheckSquare className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            Timesheet Approvals Queue
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Review and authorize submitted team timesheet logs. Approved entries lock permanently and update task actual hours.
          </p>
        </div>

        {/* Quick Stats Banner */}
        <div className="flex items-center gap-3 flex-wrap">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          <div className="px-3.5 py-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs flex items-center gap-3">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Queue</span>
              <span className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                {filteredTimesheets.length} Logs
              </span>
            </div>
            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Pending Time</span>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                {totalPendingHours.toFixed(2)}h
              </span>
            </div>
            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Staff</span>
              <span className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                {uniqueEmployeesCount}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-xs overflow-hidden">
        {/* Search & View Mode Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-slate-800 p-4 gap-4">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by employee, project, task code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          <div className="flex items-center gap-3">
            {/* Bulk Selection Actions */}
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2 animate-in fade-in duration-150">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {selectedIds.size} Selected
                </span>
                <button
                  type="button"
                  onClick={handleBatchApproveSelected}
                  disabled={isBatchDeciding}
                  className="px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isBatchDeciding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  Approve Selected
                </button>
              </div>
            )}

            {/* View Mode Switcher */}
            <div className="flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                  viewMode === 'grouped'
                    ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Weekly Groups
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                Flat Table
              </button>
            </div>
          </div>
        </div>

        {/* Content Body */}
        {filteredTimesheets.length === 0 ? (
          <div className="p-12 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400 mx-auto mb-3 opacity-60" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">All caught up!</h3>
            <p className="text-xs text-slate-400 mt-1">There are no pending timesheet submissions requiring manager approval.</p>
          </div>
        ) : viewMode === 'grouped' ? (
          /* WEEKLY GROUPED CARDS */
          <div className="p-4 space-y-4">
            {weeklyGroups.map((group) => {
              const isExpanded = expandedGroups.has(group.key);
              const empName = group.employee?.name || 'Staff Member';
              const empCode = group.employee?.employeeId || group.employee?.code || 'EMP';
              const avatarUrl = group.employee?.avatar || group.employee?.userId?.avatar;
              const allGroupSelected = group.ids.every((id) => selectedIds.has(id));

              return (
                <div
                  key={group.key}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 overflow-hidden shadow-2xs transition-all"
                >
                  {/* Group Header Card */}
                  <div className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-slate-50/50 dark:bg-slate-950/20">
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={allGroupSelected}
                        onChange={() => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (allGroupSelected) {
                              group.ids.forEach((id) => next.delete(id));
                            } else {
                              group.ids.forEach((id) => next.add(id));
                            }
                            return next;
                          });
                        }}
                        className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                      />
                      <PersonAvatar name={empName} src={avatarUrl} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {empName}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold">
                            {group.weekNumber}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono truncate">
                          {empCode} · {group.employee?.email || ''}
                        </p>
                      </div>
                    </div>

                    {/* Group Metrics & Actions */}
                    <div className="flex items-center gap-3 flex-wrap md:justify-end">
                      <div className="text-right pr-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                          {group.totalHours.toFixed(1)}h Total ({group.entries.length} logs)
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {group.billableHours.toFixed(1)}h Billable · {(group.totalHours - group.billableHours).toFixed(1)}h Internal
                        </span>
                      </div>

                      {/* Single-Click Batch Approval */}
                      <button
                        type="button"
                        onClick={() => handleApproveGroup(group)}
                        disabled={isBatchDeciding}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                        title="Approve all logs for this employee's week"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve Week ({group.totalHours.toFixed(1)}h)
                      </button>

                      {/* Single-Click Batch Rejection */}
                      <button
                        type="button"
                        onClick={() => handleOpenRejectGroup(group)}
                        disabled={isBatchDeciding}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject Week
                      </button>

                      {/* Accordion Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleGroupExpand(group.key)}
                        className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                        title={isExpanded ? 'Collapse logs' : 'Expand daily breakdown'}
                      >
                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Accordion Content: Daily Entries Breakdown */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 dark:border-slate-800 p-3 bg-white dark:bg-slate-900/60 divide-y divide-slate-100 dark:divide-slate-800/60">
                      {group.entries.map((entry) => (
                        <div
                          key={entry._id}
                          className="py-2.5 px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-xl transition"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={selectedIds.has(entry._id)}
                              onChange={() => toggleSelectId(entry._id)}
                              className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500 mt-1"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                  [{entry.projectId?.code || 'PRJ'}]
                                </span>
                                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                  {entry.projectId?.name || 'Project'}
                                </span>
                                {entry.taskId && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                    <CheckSquare className="w-2.5 h-2.5 text-emerald-500" />
                                    {entry.taskId.code ? `[${entry.taskId.code}] ` : ''}{entry.taskId.title || 'Task'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                                {entry.taskDescription}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0 sm:justify-end">
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(entry.date).toISOString().slice(0, 10)}
                            </span>
                            <span className="font-mono font-bold text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg text-slate-900 dark:text-white">
                              {entry.hours}h
                            </span>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${entry.isBillable ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500'}`}>
                              {entry.isBillable ? 'Billable' : 'Internal'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTimesheet(entry);
                                setIsDecisionModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500 text-slate-700 dark:text-slate-300 hover:text-emerald-600 transition cursor-pointer"
                            >
                              Review
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* HIGH-DENSITY FLAT TABLE VIEW */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={filteredTimesheets.length > 0 && filteredTimesheets.every((t) => selectedIds.has(t._id))}
                      onChange={() => {
                        if (filteredTimesheets.every((t) => selectedIds.has(t._id))) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(filteredTimesheets.map((t) => t._id)));
                        }
                      }}
                      className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                    />
                  </th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Project & Task</th>
                  <th className="px-4 py-3">Work Date</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Activity Summary</th>
                  <th className="px-4 py-3">Classification</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTimesheets.map((entry) => (
                  <tr key={entry._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(entry._id)}
                        onChange={() => toggleSelectId(entry._id)}
                        className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <PersonAvatar name={entry.employeeId?.name} src={entry.employeeId?.avatar || entry.employeeId?.userId?.avatar} size="xs" />
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white truncate max-w-[130px]">
                            {entry.employeeId?.name || 'Staff Member'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{entry.employeeId?.employeeId || ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {entry.projectId?.code}
                      </div>
                      {entry.taskId ? (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate max-w-[150px]" title={entry.taskId.title}>
                          [{entry.taskId.code || 'TASK'}] {entry.taskId.title}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 truncate max-w-[150px]">{entry.projectId?.name}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-300">
                      {new Date(entry.date).toISOString().slice(0, 10)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg">
                        {entry.hours}h
                      </span>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {entry.taskDescription}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          entry.isBillable ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {entry.isBillable ? 'Billable' : 'Internal'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTimesheet(entry);
                          setIsDecisionModalOpen(true);
                        }}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition cursor-pointer"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Single Item Review Modal */}
      <TimesheetDecisionModal
        isOpen={isDecisionModalOpen}
        onClose={() => {
          setIsDecisionModalOpen(false);
          refetch();
        }}
        timesheet={selectedTimesheet}
      />

      {/* Batch Rejection Reason Dialog */}
      {isRejectDialogOpen && batchRejectTarget && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Reject Timesheet Batch</h3>
                <p className="text-[11px] text-slate-400">{batchRejectTarget.label}</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              These timesheets will be returned to the employee with your revision feedback:
            </p>

            <textarea
              rows={3}
              required
              placeholder="Mandatory feedback explaining what needs correction..."
              value={batchRejectionReason}
              onChange={(e) => setBatchRejectionReason(e.target.value)}
              className="w-full p-3 text-xs rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50/20 dark:bg-rose-950/20 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsRejectDialogOpen(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchReject}
                disabled={isBatchDeciding}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isBatchDeciding ? 'Rejecting...' : 'Confirm Batch Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
