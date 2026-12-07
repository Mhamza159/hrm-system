/**
 * @file TimesheetCompliancePage.jsx
 * @description Who has not logged or submitted their week: everyone's status against the hours they
 * were available (working days minus holidays and approved leave), an 8-week trend, and reminders.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.7)
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Bell, Search, CheckCircle2, Loader2, CalendarOff, FileClock, FileX2, Hourglass, Timer, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useGetMissingTimesheetsQuery, useGetComplianceTrendQuery, useRemindMissingTimesheetsMutation } from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useProjectAccess, tintBtn } from '../components/projectParts.jsx';
import { WeekSwitcher, mondayOf, r2 } from '../components/timesheetParts.jsx';
import { KpiGrid, KpiTile, Explainer, RadialGauge, fmtHours } from '../components/reportKit.jsx';
import { COMPLIANCE_STATUS, STATUS_ORDER,ComplianceTrendCard, StatusSplitCard, HoursVsExpectedCard, RosterTable } from '../components/complianceParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Dialog, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { Empty } from '../../recruitment/components/recruitmentParts.jsx';
import { useSafeMotion } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const plural = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const chipCls = (on) =>
  cn(
    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50',
    on
      ? 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:border-[#00C471]/60 dark:bg-[#00C471]/10 dark:text-emerald-300'
      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-300 dark:hover:bg-[#13221B]'
  );

export const TimesheetCompliancePage = () => {
  const { canSeeCompliance } = useProjectAccess();
  const enter = useSafeMotion();
  const [monday, setMonday] = useState(() => mondayOf());
  const [deptId, setDeptId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null); // { ids, scope: 'selected' | 'all' }
  const [sendingTo, setSendingTo] = useState(null);

  const weekStartDate = monday.toISOString();
  const departmentId = deptId || undefined;
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const departments = deptRes?.data || [];
  const { data: res, isLoading, isFetching, refetch } = useGetMissingTimesheetsQuery({ weekStartDate, departmentId });
  const { data: trendRes, isLoading: trendLoading, isFetching: trendFetching, refetch: refetchTrend } = useGetComplianceTrendQuery({ weeks: 8, departmentId });
  const [remind, { isLoading: reminding }] = useRemindMissingTimesheetsMutation();

  const data = res?.data || {};
  const trend = trendRes?.data || {};
  const roster = useMemo(() => data.roster || [], [data.roster]);
  const missingList = data.missingList || [];

  const counts = useMemo(() => Object.fromEntries(STATUS_ORDER.map((k) => [k, roster.filter((r) => r.status === k).length])), [roster]);
  const compliant = counts.submitted + counts.on_leave;
  const rate = roster.length ? (compliant / roster.length) * 100 : null;
  const hoursShort = r2(roster.reduce((s, e) => s + (e.deficitHours || 0), 0));

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster
      .filter((e) => statusFilter === 'all' || e.status === statusFilter)
      .filter((e) => !q || [e.name, e.empCode, e.department, e.manager, e.designation].some((v) => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (b.deficitHours || 0) - (a.deficitHours || 0) || a.name.localeCompare(b.name));
  }, [roster, statusFilter, search]);

  // A new week or department is a new roster: old picks no longer apply
  const resetPicks = () => setSelected(new Set());
  const changeWeek = (m) => (setMonday(m), resetPicks());
  const changeDept = (v) => (setDeptId(v), resetPicks());
  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = (ids, on) => setSelected((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });

  const send = async (employeeIds, key) => {
    setSendingTo(key);
    try {
      const r = await remind({ weekStartDate, employeeIds }).unwrap();
      toast.success(r?.message || `Reminder sent to ${plural(employeeIds.length)}`);
      setConfirm(null);
      setSelected((s) => { const n = new Set(s); employeeIds.forEach((id) => n.delete(id)); return n; });
    } catch (err) {
      toast.error(err?.data?.message || 'Could not send reminders. Try again.');
    } finally {
      setSendingTo(null);
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="table" />;

  const gaugeCaption = rate == null ? 'No one expected' : rate >= 90 ? 'On track' : rate >= 70 ? 'Needs attention' : 'Falling behind';

  return (
    <motion.div className="space-y-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <AlertTriangle className="h-5 w-5 text-amber-500" aria-hidden="true" /> Timesheet compliance
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Who logged and submitted the hours they were available this week. Holidays and approved leave are already taken off.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={() => (refetch(), refetchTrend())} isFetching={isFetching || trendFetching} />
          {canSeeCompliance && missingList.length > 0 && (
            <button type="button" className={btn.primary} onClick={() => setConfirm({ ids: missingList.map((e) => String(e.employeeId)), scope: 'all' })} disabled={reminding}>
              <Bell className="h-4 w-4" aria-hidden="true" /> Remind all flagged ({missingList.length})
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <WeekSwitcher monday={monday} onChange={changeWeek} weekNumber={data.weekNumber} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select aria-label="Department" value={deptId} onChange={(e) => changeDept(e.target.value)} className={`${inputCls} sm:w-48`}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </Select>
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Search people" placeholder="Search name, code or manager" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputCls} pl-9`} />
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_1fr]">
        <section className={cn(cardCls, 'flex flex-col justify-center p-5')} aria-label="Compliance rate this week">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Compliance this week</h2>
          <RadialGauge value={rate} label="Compliance rate" caption={gaugeCaption} bands={{ good: 90, warning: 70 }} />
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            {roster.length ? `${compliant} of ${plural(roster.length)} submitted or were on leave` : 'No active employees in this filter'}
          </p>
        </section>
        <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-3">
          <KpiTile icon={CheckCircle2} label="Submitted on time" value={counts.submitted} tone="emerald" hint="Sent in the full hours they were expected to work" />
          <KpiTile icon={CalendarOff} label="On leave" value={counts.on_leave} tone="slate" hint="Leave or a holiday covered the week, so no hours were owed" />
          <KpiTile icon={FileClock} label="Draft not sent" value={counts.draft_only} tone="amber" hint="Hours entered but not submitted, or a rejected entry not fixed" />
          <KpiTile icon={FileX2} label="Nothing logged" value={counts.nothing_logged} tone="rose" hint="No hours entered at all for the week" />
          <KpiTile icon={Timer} label="Under hours" value={counts.under_hours} tone="amber" hint="Everything submitted, but fewer hours than expected" />
          <KpiTile icon={Hourglass} label="Total hours short" value={hoursShort} format={fmtHours} tone="rose" hint="Expected hours minus logged hours, added up for everyone short" />
        </KpiGrid>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <ComplianceTrendCard weeks={trend.weeks} loading={trendLoading} />
        <StatusSplitCard roster={roster} />
      </div>
      <HoursVsExpectedCard roster={roster} />

      <section className={cn(cardCls, 'overflow-hidden')}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 dark:border-[#1A3125] lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Everyone this week</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Worst first. Tick flagged people to remind just them.</p>
          </div>
          {canSeeCompliance && selected.size > 0 && (
            <button type="button" className={tintBtn.emerald} onClick={() => setConfirm({ ids: [...selected], scope: 'selected' })} disabled={reminding}>
              <Send className="h-3.5 w-3.5" aria-hidden="true" /> Remind selected ({selected.size})
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 px-5 py-3" role="group" aria-label="Filter by status">
          {[['all', 'Everyone', roster.length], ...STATUS_ORDER.map((k) => [k, COMPLIANCE_STATUS[k].label, counts[k]])].map(([k, label, n]) => (
            <button key={k} type="button" aria-pressed={statusFilter === k} onClick={() => setStatusFilter(k)} className={chipCls(statusFilter === k)}>
              {label} <span className="tabular-nums opacity-70">{n}</span>
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <div className="p-4">
            <Empty icon={CheckCircle2} title={search || statusFilter !== 'all' ? 'No one matches these filters' : 'No one to show'}>
              {search || statusFilter !== 'all' ? 'Try a different name, code or status.' : 'There are no active employees in this filter for this week.'}
            </Empty>
          </div>
        ) : (
          <RosterTable
            rows={rows}
            lastSubmitted={trend.lastSubmitted}
            canRemind={canSeeCompliance}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onRemindOne={(id) => send([id], id)}
            sendingTo={sendingTo}
            reminding={reminding}
          />
        )}
      </section>

      <Explainer>
        <p>A person is compliant for the week when they submitted all the hours they were expected to work, or when they owed no hours at all.</p>
        <p>People on leave count as compliant: leave or a public holiday covered their working days, so there was nothing for them to log.</p>
        <p>Expected hours are the working days in the week minus holidays and approved leave, times 8 hours a day.</p>
        <p>Hours short is expected hours minus logged hours. Draft entries count as logged but not as submitted, so a person with drafts is flagged until they send them.</p>
        <p>The trend shows the same rate for each of the last 8 weeks. Reminders send each person an in-app notification asking them to complete and submit the week.</p>
      </Explainer>

      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        busy={reminding}
        icon={Bell}
        width="max-w-md"
        title={confirm ? `Remind ${plural(confirm.ids.length)}?` : ''}
        subtitle={data.weekNumber}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirm(null)} disabled={reminding}>
              Cancel
            </button>
            <button type="button" className={btn.primary} onClick={() => send(confirm.ids, 'bulk')} disabled={reminding}>
              {sendingTo === 'bulk' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Send {confirm?.ids.length} {confirm?.ids.length === 1 ? 'reminder' : 'reminders'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Each person gets an in-app notification asking them to complete and submit this week&apos;s timesheet.
          {confirm?.scope === 'all' ? ' This includes everyone flagged this week, whatever filters are on.' : ' Only the people you ticked are included.'}
        </p>
      </Dialog>
    </motion.div>
  );
};
