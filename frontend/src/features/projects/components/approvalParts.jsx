/**
 * @file approvalParts.jsx
 * @description Pieces for the timesheet approvals page: queue grouping and chart maths, a bar card
 * with a table view, the per-person queue card with its 7-day strip, the person detail dialog
 * (submission / history / projects) and the "Decided" tab.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { CheckCircle2, XCircle, Eye, BarChart3, Table2, ListChecks, History, PieChart as PieIcon, ChevronLeft, ChevronRight, Receipt, UserRound, Inbox } from 'lucide-react';
import { useGetDecidedTimesheetsQuery } from '../projectsApi.js';
import { Avatar, Dialog, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { Empty } from '../../recruitment/components/recruitmentParts.jsx';
import { Chip, tabBarCls, tabCls, tintBtn } from './projectParts.jsx';
import { ChartCard, ChartEmpty, Donut, StatusPill, useChartTheme, foldOther, fmtHours, fmtDateTime, fmtDay, timeAgo } from './reportKit.jsx';
import { ViewToggle, ChartTooltip, ChartLegend, r2, weekRange, mondayOf, storedMonday, addDays, isoDay, weekDays } from './timesheetParts.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

// ----------------------------------------------------------------- data helpers
export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const sumHours = (rows) => r2(rows.reduce((s, e) => s + (Number(e.hours) || 0), 0));
/** Monday eight weeks back (this week included), as YYYY-MM-DD for the decided list's `from` */
export const eightWeeksFrom = () => isoDay(addDays(mondayOf(), -49));
/** Older rows predate decidedAt/decidedBy; fall back to the approval stamp */
export const decidedAtOf = (e) => e.decidedAt || e.approvedAt || null;
export const deciderOf = (e) => e.decidedBy?.name || e.approvedBy?.name || '—';
export const DECISION = { approved: { status: 'good', label: 'Approved' }, rejected: { status: 'critical', label: 'Rejected' } };

/** One group per person per week, earliest week first */
export function groupByPersonWeek(rows) {
  const map = new Map();
  for (const t of rows) {
    const monday = storedMonday(t.weekStartDate || t.date);
    const key = `${t.employeeId?._id}_${t.weekNumber || monday.toISOString()}`;
    if (!map.has(key)) map.set(key, { key, employee: t.employeeId, weekNumber: t.weekNumber, monday, entries: [], total: 0, billable: 0, submittedAt: null });
    const g = map.get(key);
    g.entries.push(t);
    g.total = r2(g.total + t.hours);
    if (t.isBillable) g.billable = r2(g.billable + t.hours);
    if (t.submittedAt && (!g.submittedAt || new Date(t.submittedAt) > new Date(g.submittedAt))) g.submittedAt = t.submittedAt;
  }
  for (const g of map.values()) g.entries.sort((a, b) => new Date(a.date) - new Date(b.date));
  return [...map.values()].sort((a, b) => a.monday - b.monday || String(a.employee?.name).localeCompare(String(b.employee?.name)));
}

/** Hours per weekday (stored dates are UTC midnight) */
export const hoursByWeekday = (rows) => DOW.map((label, i) => ({ label, hours: sumHours(rows.filter((e) => (new Date(e.date).getUTCDay() + 6) % 7 === i)) }));

/** Hours per project, folded to six slices for the donut */
export function hoursByProject(rows) {
  const map = new Map();
  for (const e of rows) {
    const name = e.projectId ? `${e.projectId.code ? `${e.projectId.code} · ` : ''}${e.projectId.name || ''}` : 'No project';
    map.set(name, r2((map.get(name) || 0) + e.hours));
  }
  return foldOther([...map].map(([name, value]) => ({ name, value })), 'value', 6, 'Other', ['value']);
}

/** Approved vs rejected hours per week for the last eight weeks, oldest first */
export function weeklyDecisions(rows) {
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(), -7 * (7 - i)));
  return weeks.map((m) => {
    const inWeek = rows.filter((e) => storedMonday(e.weekStartDate || e.date).getTime() === m.getTime());
    const short = new Date(m).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    return {
      label: short,
      fullLabel: `Week of ${weekRange(m)}`,
      approved: sumHours(inWeek.filter((e) => e.status === 'approved')),
      rejected: sumHours(inWeek.filter((e) => e.status === 'rejected'))
    };
  });
}

export const DECISION_SERIES = [
  { key: 'approved', name: 'Approved hours', color: (t) => t.status('good') },
  { key: 'rejected', name: 'Rejected hours', color: (t) => t.status('critical') }
];

// ----------------------------------------------------------------- small pieces
export const Checkbox = ({ checked, indeterminate, onChange, label }) => (
  <input
    type="checkbox"
    aria-label={label}
    checked={checked}
    ref={(el) => el && (el.indeterminate = !!indeterminate)}
    onChange={onChange}
    className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#00C471] focus:ring-[#00C471] dark:border-slate-600 cursor-pointer"
  />
);

export const TaskLabel = ({ e }) => (
  <>
    <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">{e.projectId?.code}</span>
    {e.taskId ? (
      <span className="text-slate-700 dark:text-slate-200">
        {' '}· {e.taskId.taskCode && <span className="font-mono text-[11px] text-slate-400">{e.taskId.taskCode} </span>}
        {e.taskId.title}
      </span>
    ) : (
      <span className="text-slate-400"> · No task</span>
    )}
  </>
);

const BillFlag = ({ billable }) => <Chip meta={{ label: billable ? 'Billable' : 'Non-billable', tone: billable ? 'emerald' : 'slate' }} />;
const ChartSkeleton = () => <div className="h-56 animate-pulse rounded-lg bg-slate-100 dark:bg-[#0A110D]" aria-label="Loading chart" />;
const th = 'px-3 py-2.5 text-left font-semibold';

/**
 * Bar chart card with a chart/table switch. `series`: [{ key, name, color?(theme) }]; two or more stack.
 */
export function BarCard({ title, subtitle, data, series, loading, empty, className }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const colors = series.map((s, i) => (s.color ? s.color(t) : t.series[i]));
  const has = data.some((d) => series.some((s) => d[s.key] > 0));
  const stacked = series.length > 1;
  return (
    <ChartCard
      className={className}
      title={title}
      subtitle={subtitle}
      actions={<ViewToggle asTable={asTable} onChange={setAsTable} icons={[BarChart3, Table2]} />}
      footer={stacked && has && !asTable && !loading ? <ChartLegend items={series.map((s, i) => ({ label: s.name, color: colors[i] }))} /> : null}
    >
      {loading ? (
        <ChartSkeleton />
      ) : !has ? (
        <ChartEmpty>{empty}</ChartEmpty>
      ) : asTable ? (
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr>
                <th scope="col" className={th}>Period</th>
                {series.map((s) => <th key={s.key} scope="col" className={cn(th, 'text-right')}>{s.name}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {data.map((d) => (
                <tr key={d.label}>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{d.fullLabel || d.label}</td>
                  {series.map((s) => <td key={s.key} className="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-white">{fmtHours(d[s.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="label" tick={t.tick} axisLine={false} tickLine={false} />
              <YAxis tick={t.tick} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={fmtHours} />} />
              {series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} name={s.name} fill={colors[i]} stackId={stacked ? 'a' : undefined} maxBarSize={28} radius={i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}

/** Mon–Sun mini bars of the hours in one submitted week */
export function WeekStrip({ monday, entries }) {
  const days = weekDays(monday);
  const hrs = days.map((d) => sumHours(entries.filter((e) => isoDay(e.date) === isoDay(d))));
  const max = Math.max(8, ...hrs);
  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="Hours per day this week">
      {days.map((d, i) => (
        <li key={DOW[i]} className="flex flex-col items-center gap-1" title={`${DOW[i]}: ${fmtHours(hrs[i])}`}>
          <div className="flex h-10 w-full items-end overflow-hidden rounded-md bg-slate-100 dark:bg-[#0A110D]">
            <div className="w-full rounded-t-md bg-[#00C471] transition-[height]" style={{ height: `${(hrs[i] / max) * 100}%` }} />
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{DOW[i]}</span>
          <span className="text-[10px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">{hrs[i] ? `${hrs[i]}h` : '–'}</span>
        </li>
      ))}
    </ol>
  );
}

/** One waiting week for one person */
export function PersonCard({ g, nSel, canApprove, deciding, onToggle, onApprove, onReject, onView }) {
  const emp = g.employee || {};
  const who = emp.name || 'Employee';
  const n = g.entries.length;
  const projects = [...new Map(g.entries.filter((e) => e.projectId).map((e) => [e.projectId._id || e.projectId.code, e.projectId])).values()];
  return (
    <article className={cn(cardCls, 'flex h-full flex-col gap-4 p-4 transition-shadow hover:shadow-md')}>
      <div className="flex items-start gap-3">
        {canApprove && (
          <span className="pt-3">
            <Checkbox label={`Select ${who}'s week`} checked={nSel === n} indeterminate={nSel > 0 && nSel < n} onChange={onToggle} />
          </span>
        )}
        <Avatar name={who} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{who}</p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono">{emp.employeeCode || '—'}</span>
            {emp.designationId?.title && ` · ${emp.designationId.title}`}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{emp.departmentId?.name || 'No department'}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{fmtHours(g.total)}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{n} {n === 1 ? 'entry' : 'entries'}</p>
        </div>
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          Week of {weekRange(g.monday)}
          {g.weekNumber && <span className="font-mono"> · {g.weekNumber}</span>}
        </span>
        <span>Submitted {timeAgo(g.submittedAt)} · {fmtDateTime(g.submittedAt)}</span>
      </div>
      <WeekStrip monday={g.monday} entries={g.entries} />
      <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <Receipt className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        {fmtHours(g.billable)} billable · {fmtHours(r2(g.total - g.billable))} non-billable
      </p>
      {projects.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {projects.map((p) => (
            <Chip key={p._id || p.code} className="font-mono">
              <span title={p.name}>{p.code || p.name}</span>
            </Chip>
          ))}
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-[#1A3125]">
        <button type="button" className={btn.ghost} onClick={onView}>
          <Eye className="h-4 w-4" aria-hidden="true" /> View details
        </button>
        {canApprove && (
          <span className="ml-auto flex gap-2">
            <button type="button" className={tintBtn.rose} onClick={onReject} disabled={deciding}>
              <XCircle className="h-4 w-4" aria-hidden="true" /> Reject week
            </button>
            <button type="button" className={tintBtn.emerald} onClick={onApprove} disabled={deciding}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve week
            </button>
          </span>
        )}
      </div>
    </article>
  );
}

// ----------------------------------------------------------------- person detail dialog
const DETAIL_TABS = [
  { id: 'submission', label: 'This submission', icon: ListChecks },
  { id: 'history', label: 'History', icon: History },
  { id: 'projects', label: 'Projects', icon: PieIcon }
];

/**
 * One person's waiting week. Approve / reject go back through the page so they share its
 * mutation, toasts and the reason dialog.
 */
export function PersonDetailDialog({ group, onClose, canApprove, deciding, onApprove, onReject }) {
  const [tab, setTab] = useState('submission');
  useEffect(() => setTab('submission'), [group?.key]);
  const emp = group?.employee || {};
  const from = useMemo(eightWeeksFrom, []);
  // shortcut: newest 200 decisions in 8 weeks, plenty for one person; page if that ever overflows
  const { data: hist, isLoading } = useGetDecidedTimesheetsQuery({ employeeId: emp._id, status: 'all', from, limit: 200 }, { skip: !group || !emp._id });
  const histRows = useMemo(() => hist?.data || [], [hist]);
  const weekly = useMemo(() => weeklyDecisions(histRows), [histRows]);
  const days = useMemo(() => {
    const map = new Map();
    for (const e of group?.entries || []) {
      const k = isoDay(e.date);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
    return [...map];
  }, [group]);
  const who = emp.name || 'Employee';
  const ids = (group?.entries || []).map((e) => e._id);

  return (
    <Dialog
      open={!!group}
      onClose={onClose}
      busy={deciding}
      width="max-w-4xl"
      height="h-[85vh]"
      icon={UserRound}
      title={who}
      subtitle={group && `Week of ${weekRange(group.monday)} · ${fmtHours(group.total)} waiting`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={deciding}>
            Close
          </button>
          {canApprove && group && (
            <>
              <button type="button" className={tintBtn.rose} onClick={() => onReject(ids, `${who}, ${weekRange(group.monday)}`)} disabled={deciding}>
                Reject week
              </button>
              <button type="button" className={btn.primary} onClick={() => onApprove(ids, `${group.total}h for ${who}`)} disabled={deciding}>
                Approve {fmtHours(group.total)}
              </button>
            </>
          )}
        </>
      }
    >
      {group && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Avatar name={who} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-mono">{emp.employeeCode || '—'}</span>
                {emp.designationId?.title && ` · ${emp.designationId.title}`} · {emp.departmentId?.name || 'No department'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{emp.email}</p>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {fmtHours(group.billable)} billable · {fmtHours(r2(group.total - group.billable))} non-billable
            </p>
          </div>

          <div className={tabBarCls} role="tablist" aria-label="Person detail">
            {DETAIL_TABS.map((x) => (
              <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={tabCls(tab === x.id)} onClick={() => setTab(x.id)}>
                <x.icon className="h-3.5 w-3.5" aria-hidden="true" /> {x.label}
              </button>
            ))}
          </div>

          {tab === 'submission' && (
            <div className="space-y-4">
              {days.map(([day, entries]) => (
                <section key={day} className="rounded-xl border border-slate-200 dark:border-[#1A3125]">
                  <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200">
                    <span>{fmtDay(day)}</span>
                    <span className="tabular-nums">{fmtHours(sumHours(entries))}</span>
                  </header>
                  <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                    {entries.map((e) => (
                      <li key={e._id} className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="truncate"><TaskLabel e={e} /></p>
                          <p className="truncate text-[11px] text-slate-400">{e.projectId?.name}</p>
                          <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{e.taskDescription}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <BillFlag billable={e.isBillable} />
                          <span className="w-12 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{fmtHours(e.hours)}</span>
                          {canApprove && (
                            <>
                              <button type="button" className={tintBtn.rose} aria-label={`Reject ${e.hours}h on ${fmtDay(e.date)}`} onClick={() => onReject([e._id], `${who}, ${fmtDay(e.date)}`)} disabled={deciding}>
                                <XCircle className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button type="button" className={tintBtn.emerald} aria-label={`Approve ${e.hours}h on ${fmtDay(e.date)}`} onClick={() => onApprove([e._id], `${e.hours}h for ${who}`)} disabled={deciding}>
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-4">
              <BarCard
                title="Decisions over the last 8 weeks"
                subtitle="Hours approved and rejected, by the week the work was done"
                data={weekly}
                series={DECISION_SERIES}
                loading={isLoading}
                empty={`No approved or rejected time for ${who} in the last 8 weeks.`}
              />
              <DecisionTable rows={histRows.slice(0, 30)} loading={isLoading} showPerson={false} emptyText="No decisions yet." />
              {histRows.length > 30 && <p className="text-xs text-slate-500 dark:text-slate-400">Showing the 30 most recent of {histRows.length} decisions. See the Decided tab for all.</p>}
            </div>
          )}

          {tab === 'projects' && (
            <ChartCard title="Submitted hours by project" subtitle="Where this week's waiting hours went" bodyClass="px-5 pb-5">
              <Donut data={hoursByProject(group.entries)} format={fmtHours} centerLabel="submitted" />
            </ChartCard>
          )}
        </div>
      )}
    </Dialog>
  );
}

// ----------------------------------------------------------------- decided list
/** Approved and rejected entries, newest decision first */
export function DecisionTable({ rows, loading, showPerson = true, emptyText }) {
  if (loading) return <ChartSkeleton />;
  if (!rows.length) return <Empty icon={Inbox} title={emptyText} />;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1A3125]">
      <table className={cn('w-full text-xs', showPerson ? 'min-w-[1000px]' : 'min-w-[820px]')}>
        <thead className="bg-slate-50/70 text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
          <tr>
            {showPerson && <th scope="col" className={th}>Person</th>}
            <th scope="col" className={th}>Date worked</th>
            <th scope="col" className={th}>Project and task</th>
            <th scope="col" className={cn(th, 'text-right')}>Hours</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Decided by</th>
            <th scope="col" className={th}>Decided at</th>
            <th scope="col" className={th}>Reason</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((e) => (
            <tr key={e._id} className="hover:bg-slate-50/70 dark:hover:bg-[#13221B]">
              {showPerson && (
                <td className="px-3 py-2.5">
                  <span className="block font-semibold text-slate-900 dark:text-white">{e.employeeId?.name || 'Employee'}</span>
                  <span className="font-mono text-[11px] text-slate-400">{e.employeeId?.employeeCode || '—'}</span>
                </td>
              )}
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{fmtDay(e.date)}</td>
              <td className="max-w-[280px] px-3 py-2.5">
                <span className="block truncate"><TaskLabel e={e} /></span>
                <span className="block truncate text-slate-500 dark:text-slate-400">{e.taskDescription}</span>
              </td>
              <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{fmtHours(e.hours)}</td>
              <td className="px-3 py-2.5">
                <StatusPill status={DECISION[e.status]?.status}>{DECISION[e.status]?.label || e.status}</StatusPill>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-200">{deciderOf(e)}</td>
              <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600 dark:text-slate-300">{fmtDateTime(decidedAtOf(e))}</td>
              <td className="max-w-[240px] px-3 py-2.5 text-slate-600 dark:text-slate-300">{e.rejectionReason || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PAGE_SIZE = 25;

/** "Decided" tab: server-side status / person / date-worked filters with paging */
export function DecidedPanel({ people }) {
  const [status, setStatus] = useState('all');
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching } = useGetDecidedTimesheetsQuery({
    status,
    page,
    limit: PAGE_SIZE,
    ...(employeeId && { employeeId }),
    ...(from && { from }),
    ...(to && { to })
  });
  const rows = data?.data || [];
  const meta = data?.meta || { total: 0, page: 1, pages: 1 };
  const change = (set) => (e) => {
    set(e.target.value);
    setPage(1);
  };
  const filtered = status !== 'all' || employeeId || from || to;

  return (
    <section className={cn(cardCls, 'space-y-4 p-4')}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Status
          <Select className={inputCls} value={status} onChange={change(setStatus)}>
            <option value="all">Approved and rejected</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Person
          <Select className={inputCls} value={employeeId} onChange={change(setEmployeeId)}>
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}{p.employeeCode ? ` (${p.employeeCode})` : ''}
              </option>
            ))}
          </Select>
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Worked from
          <input type="date" className={inputCls} value={from} max={to || undefined} onChange={change(setFrom)} />
        </label>
        <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Worked to
          <input type="date" className={inputCls} value={to} min={from || undefined} onChange={change(setTo)} />
        </label>
      </div>

      <DecisionTable rows={rows} loading={isLoading} emptyText={filtered ? 'No decisions match these filters' : 'Nothing has been approved or rejected yet'} />

      {meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            {meta.total.toLocaleString()} {meta.total === 1 ? 'entry' : 'entries'} · page {meta.page} of {meta.pages}
            {isFetching && !isLoading && ' · updating'}
          </span>
          <div className="flex gap-2">
            <button type="button" className={btn.quiet} onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || isFetching}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
            </button>
            <button type="button" className={btn.quiet} onClick={() => setPage((p) => p + 1)} disabled={page >= meta.pages || isFetching}>
              Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
