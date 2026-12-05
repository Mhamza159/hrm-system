/**
 * @file TimesheetApprovalsPage.jsx
 * @description Approval queue: submitted entries grouped by person and week, approved or rejected
 * one at a time, per week, or as a selection. A rejection always carries a reason. A second tab
 * lists what has already been decided.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.4)
 */

import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckSquare, CheckCircle2, XCircle, Search, Loader2, Users, Clock, Receipt, Inbox, LayoutGrid, Table2, Hourglass, BadgeCheck, History } from 'lucide-react';
import { toast } from 'sonner';
import { useGetPendingTimesheetsQuery, useGetDecidedTimesheetsQuery, useBatchDecideTimesheetsMutation } from '../projectsApi.js';
import { TimesheetDecisionModal } from '../components/TimesheetDecisionModal.jsx';
import { useProjectAccess, tabBarCls, tabCls } from '../components/projectParts.jsx';
import { r2, dayName, dayNum, weekRange } from '../components/timesheetParts.jsx';
import { KpiGrid, KpiTile, ChartCard, ChartEmpty, Donut, Explainer, fmtHours, fmtPct } from '../components/reportKit.jsx';
import {
  BarCard,
  Checkbox,
  DecidedPanel,
  DECISION_SERIES,
  PersonCard,
  PersonDetailDialog,
  TaskLabel,
  decidedAtOf,
  eightWeeksFrom,
  groupByPersonWeek,
  hoursByProject,
  hoursByWeekday,
  weeklyDecisions
} from '../components/approvalParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Dialog, Field, StaggerList, StaggerItem, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { Empty, Tabs } from '../../recruitment/components/recruitmentParts.jsx';
import { useSafeMotion, motionTokens } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';

const DAY_MS = 86400000;

export const TimesheetApprovalsPage = () => {
  const { canApproveTime } = useProjectAccess();
  const enter = useSafeMotion();
  const [tab, setTab] = useState('waiting');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('grouped');
  const [selected, setSelected] = useState(() => new Set());
  const [reviewing, setReviewing] = useState(null);
  const [detailKey, setDetailKey] = useState(null);
  const [rejecting, setRejecting] = useState(null); // { ids, label }
  const [reason, setReason] = useState('');

  const from = useMemo(eightWeeksFrom, []);
  const { data: res, isLoading, isFetching, refetch } = useGetPendingTimesheetsQuery({ limit: 200 });
  // Last 8 weeks of decisions (by date worked) for the trend chart and the "approved in 7 days" tile
  const { data: decidedRes, isLoading: decidedLoading, refetch: refetchDecided } = useGetDecidedTimesheetsQuery({ status: 'all', from, limit: 200 });
  const [batchDecide, { isLoading: deciding }] = useBatchDecideTimesheetsMutation();

  // The queue is submitted entries only; anything else is not decidable
  const all = useMemo(() => (res?.data || []).filter((t) => t.status === 'submitted'), [res]);
  const decided = useMemo(() => decidedRes?.data || [], [decidedRes]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((t) =>
      [t.employeeId?.name, t.employeeId?.employeeCode, t.projectId?.name, t.projectId?.code, t.taskId?.taskCode, t.taskId?.title, t.taskDescription].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [all, search]);
  const groups = useMemo(() => groupByPersonWeek(rows), [rows]);
  // The detail dialog follows the live queue, so it updates (or closes) as entries are decided
  const detail = useMemo(() => (detailKey ? groupByPersonWeek(all).find((g) => g.key === detailKey) || null : null), [all, detailKey]);

  // Headline numbers cover the whole queue, not the search
  const stats = useMemo(() => {
    const total = r2(all.reduce((s, t) => s + t.hours, 0));
    const billable = r2(all.filter((t) => t.isBillable).reduce((s, t) => s + t.hours, 0));
    const firstSubmit = all.reduce((m, t) => Math.min(m, new Date(t.submittedAt || t.date).getTime()), Infinity);
    const weekAgo = Date.now() - 7 * DAY_MS;
    const recent = decided.filter((t) => t.status === 'approved' && decidedAtOf(t) && new Date(decidedAtOf(t)).getTime() >= weekAgo);
    return {
      total,
      billable,
      people: new Set(all.map((t) => t.employeeId?._id)).size,
      sheets: groupByPersonWeek(all).length,
      oldestDays: Number.isFinite(firstSubmit) ? Math.floor((Date.now() - firstSubmit) / DAY_MS) : null,
      billableShare: total ? (billable / total) * 100 : null,
      approved7: r2(recent.reduce((s, t) => s + t.hours, 0)),
      approved7Count: recent.length
    };
  }, [all, decided]);
  const byProject = useMemo(() => hoursByProject(all), [all]);
  const byDay = useMemo(() => hoursByWeekday(all), [all]);
  const weekly = useMemo(() => weeklyDecisions(decided), [decided]);
  const people = useMemo(() => {
    const map = new Map();
    for (const t of [...all, ...decided]) if (t.employeeId?._id) map.set(t.employeeId._id, t.employeeId);
    return [...map.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [all, decided]);
  const decidedCapped = (decidedRes?.meta?.total || 0) > decided.length;

  const totalHours = r2(rows.reduce((s, t) => s + t.hours, 0));
  const billableHours = r2(rows.filter((t) => t.isBillable).reduce((s, t) => s + t.hours, 0));
  const selIds = rows.filter((t) => selected.has(t._id)).map((t) => t._id);
  const selHours = r2(rows.filter((t) => selected.has(t._id)).reduce((s, t) => s + t.hours, 0));

  const toggle = (ids, on) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  const approve = async (ids, label) => {
    try {
      const r = await batchDecide({ ids, decision: 'approved' }).unwrap();
      toast.success(r?.message || `Approved ${label}`);
      toggle(ids, false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not approve. Try again.');
    }
  };
  const reject = async () => {
    if (reason.trim().length < 3) return;
    try {
      const r = await batchDecide({ ids: rejecting.ids, decision: 'rejected', rejectionReason: reason.trim() }).unwrap();
      toast.success(r?.message || 'Returned to the employee');
      toggle(rejecting.ids, false);
      setRejecting(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not reject. Try again.');
    }
  };
  const askReject = (ids, label) => {
    setReason('');
    setRejecting({ ids, label });
  };

  if (isLoading && !res) return <ScreenSkeleton variant="table" />;

  const oldest = stats.oldestDays;
  return (
    <motion.div className="space-y-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <CheckSquare className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Timesheet approvals
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Check the hours your team sent in, then approve them or send them back with a reason.</p>
        </div>
        <RefreshButton
          onRefresh={() => {
            refetch();
            refetchDecided();
          }}
          isFetching={isFetching}
        />
      </header>

      <KpiGrid cols="sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiTile icon={Inbox} tone="blue" label="Entries waiting" value={all.length} hint={`${stats.sheets} weekly ${stats.sheets === 1 ? 'sheet' : 'sheets'} sent in and not yet decided`} />
        <KpiTile icon={Clock} label="Hours to review" value={stats.total} format={fmtHours} hint="All hours in those entries added together" />
        <KpiTile icon={Users} tone="violet" label="People waiting" value={stats.people} hint="People with at least one entry waiting on a decision" />
        <KpiTile
          icon={Hourglass}
          tone="amber"
          label="Oldest waiting"
          value={oldest == null ? '—' : oldest === 0 ? 'Today' : `${oldest} ${oldest === 1 ? 'day' : 'days'}`}
          status={oldest == null ? undefined : oldest >= 7 ? 'critical' : oldest >= 3 ? 'warning' : 'good'}
          statusText={oldest == null ? undefined : oldest >= 7 ? 'Over a week' : oldest >= 3 ? 'Getting old' : 'On time'}
          hint="Days since the earliest waiting entry was sent in"
        />
        <KpiTile icon={Receipt} tone="slate" label="Billable share" value={stats.billableShare == null ? '—' : fmtPct(stats.billableShare)} hint="Part of the waiting hours that can be charged to a client" />
        <KpiTile
          icon={BadgeCheck}
          label="Approved in last 7 days"
          value={decidedLoading ? '—' : stats.approved7}
          format={fmtHours}
          hint={`${stats.approved7Count} ${stats.approved7Count === 1 ? 'entry' : 'entries'} signed off this past week${decidedCapped ? ' (from the latest 200 decisions)' : ''}`}
        />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Waiting hours by project" subtitle="Which projects the queue is for" bodyClass="px-5 pb-5">
          {byProject.length ? <Donut data={byProject} format={fmtHours} centerLabel="waiting" /> : <ChartEmpty>Nothing is waiting, so there is no project split to show.</ChartEmpty>}
        </ChartCard>
        <BarCard title="Waiting hours by day of week" subtitle="On which weekdays the waiting hours were worked" data={byDay} series={[{ key: 'hours', name: 'Hours' }]} empty="Nothing is waiting right now." />
        <BarCard
          title="Decisions over the last 8 weeks"
          subtitle="Hours approved and rejected, by the week the work was done"
          data={weekly}
          series={DECISION_SERIES}
          loading={decidedLoading}
          empty="No time has been approved or rejected in the last 8 weeks."
        />
      </div>

      <div className={tabBarCls} role="tablist" aria-label="Approvals">
        <button type="button" role="tab" aria-selected={tab === 'waiting'} className={tabCls(tab === 'waiting')} onClick={() => setTab('waiting')}>
          <Inbox className="h-3.5 w-3.5" aria-hidden="true" /> Waiting <span className="tabular-nums opacity-80">{all.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'decided'} className={tabCls(tab === 'decided')} onClick={() => setTab('decided')}>
          <History className="h-3.5 w-3.5" aria-hidden="true" /> Decided
        </button>
      </div>

      {tab === 'decided' ? (
        <DecidedPanel people={people} />
      ) : (
        <section className={cn(cardCls, 'overflow-hidden')}>
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1A3125]">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input type="search" aria-label="Search entries" placeholder="Search person, code, project or task" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputCls} pl-9`} />
            </div>
            <Tabs
              label="approvals-view"
              value={view}
              onChange={setView}
              tabs={[
                { value: 'grouped', label: 'By person and week', icon: LayoutGrid },
                { value: 'table', label: 'All entries', icon: Table2 }
              ]}
            />
          </div>

          <AnimatePresence>
            {canApproveTime && selIds.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: -motionTokens.distance.xs }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: motionTokens.duration.fast }}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-emerald-50/60 px-4 py-2.5 dark:border-[#1A3125] dark:bg-[#00C471]/5"
              >
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {selIds.length} selected · {selHours}h
                </span>
                <div className="flex gap-2">
                  <button type="button" className={btn.ghost} onClick={() => setSelected(new Set())}>
                    Clear
                  </button>
                  <button type="button" className={`${btn.quiet} text-rose-600 dark:text-rose-400`} onClick={() => askReject(selIds, `${selIds.length} entries`)} disabled={deciding}>
                    <XCircle className="h-4 w-4" /> Reject {selIds.length}
                  </button>
                  <button type="button" className={btn.primary} onClick={() => approve(selIds, `${selIds.length} entries`)} disabled={deciding}>
                    {deciding ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Approve {selIds.length} {selIds.length === 1 ? 'entry' : 'entries'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {rows.length === 0 ? (
            <div className="p-4">
              <Empty icon={CheckCircle2} title={search ? 'No entries match your search' : 'All caught up'}>
                {search ? 'Try a name, employee code or task code.' : 'Nobody you approve for has submitted time that is waiting on you.'}
              </Empty>
            </div>
          ) : view === 'grouped' ? (
            <StaggerList className="grid gap-4 p-4 md:grid-cols-2 2xl:grid-cols-3">
              {groups.map((g) => {
                const ids = g.entries.map((e) => e._id);
                const nSel = ids.filter((id) => selected.has(id)).length;
                const who = g.employee?.name || 'Employee';
                return (
                  <StaggerItem key={g.key}>
                    <PersonCard
                      g={g}
                      nSel={nSel}
                      canApprove={canApproveTime}
                      deciding={deciding}
                      onToggle={() => toggle(ids, nSel !== ids.length)}
                      onApprove={() => approve(ids, `${g.total}h for ${who}`)}
                      onReject={() => askReject(ids, `${who}, ${weekRange(g.monday)}`)}
                      onView={() => setDetailKey(g.key)}
                    />
                  </StaggerItem>
                );
              })}
            </StaggerList>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-xs">
                <thead className="bg-slate-50/70 text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
                  <tr>
                    {canApproveTime && (
                      <th scope="col" className="w-10 px-4 py-2.5">
                        <Checkbox label="Select all" checked={rows.every((t) => selected.has(t._id))} indeterminate={selIds.length > 0 && selIds.length < rows.length} onChange={() => toggle(rows.map((t) => t._id), !rows.every((t) => selected.has(t._id)))} />
                      </th>
                    )}
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">Person</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">Day</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">Project and task</th>
                    <th scope="col" className="px-3 py-2.5 text-left font-semibold">Billing</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">Hours</th>
                    <th scope="col" className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {rows.map((e) => (
                    <tr key={e._id} className="hover:bg-slate-50/70 dark:hover:bg-[#13221B]">
                      {canApproveTime && (
                        <td className="px-4 py-2.5">
                          <Checkbox label="Select entry" checked={selected.has(e._id)} onChange={() => toggle([e._id], !selected.has(e._id))} />
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <span className="block font-semibold text-slate-900 dark:text-white">{e.employeeId?.name || 'Employee'}</span>
                        <span className="font-mono text-[11px] text-slate-400">{e.employeeId?.employeeCode || '—'}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">
                        {dayName(e.date)} {dayNum(e.date)}
                      </td>
                      <td className="max-w-[320px] px-3 py-2.5">
                        <span className="block truncate">
                          <TaskLabel e={e} />
                        </span>
                        <span className="block truncate text-slate-500">{e.taskDescription}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{e.isBillable ? 'Billable' : 'Non-billable'}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{e.hours}h</td>
                      <td className="px-3 py-2.5 text-right">
                        <button type="button" className={btn.ghost} onClick={() => setReviewing(e)}>
                          {canApproveTime ? 'Review' : 'View'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 font-semibold text-slate-900 dark:border-[#1A3125] dark:text-white">
                    <td colSpan={canApproveTime ? 5 : 4} className="px-4 py-2.5">
                      Total · {billableHours}h billable
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{totalHours}h</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      <Explainer title="What approving and rejecting do">
        <p>Approving an entry locks it: the employee can no longer change it, and its hours start counting on the task, in utilization and in project profitability reports.</p>
        <p>Approving does not change anyone&apos;s salary. Pay is worked out separately; approved hours only feed the time and cost reports.</p>
        <p>Rejecting sends the entry back to the employee with your reason. They see it next to the entry, can fix it and send it in again, and it comes back to this queue.</p>
        <p>You cannot approve or reject your own time. Someone above you has to, so nobody signs off their own hours. The Super Admin is the one exception, as nobody sits above them.</p>
        <p>The charts above count waiting hours from the whole queue, and decisions by the week the work was done.</p>
      </Explainer>

      <TimesheetDecisionModal isOpen={!!reviewing} onClose={() => setReviewing(null)} timesheet={reviewing} />

      <PersonDetailDialog group={detail} onClose={() => setDetailKey(null)} canApprove={canApproveTime} deciding={deciding} onApprove={approve} onReject={askReject} />

      {/* Rendered last so it sits above the person dialog when opened from it */}
      <Dialog
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        busy={deciding}
        width="max-w-md"
        icon={XCircle}
        title={`Reject ${rejecting?.ids.length || ''} ${rejecting?.ids.length === 1 ? 'entry' : 'entries'}`}
        subtitle={rejecting?.label}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setRejecting(null)} disabled={deciding}>
              Cancel
            </button>
            <button type="button" className={btn.danger} onClick={reject} disabled={deciding || reason.trim().length < 3}>
              {deciding && <Loader2 className="h-4 w-4 animate-spin" />} Reject and send back
            </button>
          </>
        }
      >
        <Field label="Reason" htmlFor="batch-reason" hint="The employee sees this on each entry and can fix and resubmit." error={reason && reason.trim().length < 3 ? 'Write at least 3 characters.' : null}>
          <textarea id="batch-reason" rows={3} maxLength={1000} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Friday hours are missing task details" />
        </Field>
      </Dialog>
    </motion.div>
  );
};
