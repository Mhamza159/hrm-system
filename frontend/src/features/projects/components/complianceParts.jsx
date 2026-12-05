/**
 * @file complianceParts.jsx
 * @description Pieces for the Timesheet compliance page: status meta, the 8-week trend, the
 * status split donut, hours logged vs expected per person, and the roster table.
 */

import React, { useMemo, useState } from 'react';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { BarChart3, Loader2, Send, Table2 } from 'lucide-react';
import { Avatar, btn } from '../../../components/common/kit.jsx';
import { ChartCard, ChartEmpty, Donut, Meter, StatusPill, fmtHours, fmtPct, timeAgo, useChartTheme } from './reportKit.jsx';
import { ChartTooltip, ChartLegend, ViewToggle, r2 } from './timesheetParts.jsx';

/** Worst first: the order drives sorting, filter chips and the donut */
export const COMPLIANCE_STATUS = {
  nothing_logged: { label: 'Nothing logged', status: 'critical', hint: 'No hours entered at all for the week' },
  draft_only: { label: 'Draft not sent', status: 'warning', hint: 'Hours entered but not submitted, or a rejected entry not fixed' },
  under_hours: { label: 'Under hours', status: 'warning', hint: 'Everything submitted, but fewer hours than expected' },
  on_leave: { label: 'On leave', status: 'neutral', hint: 'Leave or holiday covered the week, so no hours were owed' },
  submitted: { label: 'Submitted', status: 'good', hint: 'Submitted the full expected hours' }
};
export const STATUS_ORDER = Object.keys(COMPLIANCE_STATUS);
export const isCompliant = (s) => s === 'submitted' || s === 'on_leave';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const shortWeek = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short' });
const ChartSkeleton = () => <div className="h-56 animate-pulse rounded-lg bg-slate-100 dark:bg-[#0A110D]" aria-label="Loading chart" />;

const thCls = 'px-3 py-2.5 text-left font-semibold';
const tableHead = 'bg-slate-50/70 text-slate-500 dark:bg-[#0A110D] dark:text-slate-400';

// ----------------------------------------------------------------- trend
export function ComplianceTrendCard({ weeks = [], loading }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const rows = weeks.map((w) => ({ ...w, label: shortWeek(w.weekStartDate), fullLabel: `Week of ${shortWeek(w.weekStartDate)} (${w.weekNumber})` }));
  const hasData = rows.some((r) => r.totalEmployees > 0);
  return (
    <ChartCard
      title="Compliance rate, last 8 weeks"
      subtitle="Share of people who submitted their week or were on leave. Dashed line is the 90% target."
      actions={<ViewToggle asTable={asTable} onChange={setAsTable} icons={[BarChart3, Table2]} />}
    >
      {loading ? (
        <ChartSkeleton />
      ) : !hasData ? (
        <ChartEmpty>No one was expected to log hours in these weeks.</ChartEmpty>
      ) : asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-xs">
            <caption className="sr-only">Weekly compliance rate</caption>
            <thead className={tableHead}>
              <tr>
                <th scope="col" className={thCls}>Week</th>
                <th scope="col" className={`${thCls} text-right`}>Compliant</th>
                <th scope="col" className={`${thCls} text-right`}>Flagged</th>
                <th scope="col" className={`${thCls} text-right`}>Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {rows.map((r) => (
                <tr key={r.weekNumber} className="text-slate-700 dark:text-slate-200">
                  <td className="px-3 py-2">{r.fullLabel}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.compliant} of {r.totalEmployees}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.missing}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{fmtPct(r.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer>
            <AreaChart data={rows} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="complianceFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={t.series[0]} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={t.series[0]} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={t.grid} vertical={false} />
              <XAxis dataKey="label" tick={t.tick} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={t.tick} axisLine={false} tickLine={false} width={44} />
              <ReferenceLine y={90} stroke={t.axis} strokeDasharray="4 4" />
              <Tooltip
                cursor={{ stroke: t.grid }}
                content={<ChartTooltip format={(v, p) => `${fmtPct(v)} · ${p.payload.compliant} of ${p.payload.totalEmployees}`} />}
              />
              <Area type="monotone" dataKey="rate" name="Compliance rate" stroke={t.series[0]} strokeWidth={2} fill="url(#complianceFill)" dot={{ r: 3, fill: t.series[0] }} activeDot={{ r: 5 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- status split
export function StatusSplitCard({ roster }) {
  const t = useChartTheme();
  const data = STATUS_ORDER.map((k) => ({ name: COMPLIANCE_STATUS[k].label, value: roster.filter((r) => r.status === k).length, color: t.status(COMPLIANCE_STATUS[k].status) }));
  return (
    <ChartCard title="Where everyone stands this week" subtitle="Each person counted once, by their week status.">
      {roster.length ? (
        <div className="px-2 py-2">
          <Donut data={data} centerValue={roster.length} centerLabel="people" format={(v) => `${v} ${v === 1 ? 'person' : 'people'}`} />
        </div>
      ) : (
        <ChartEmpty>No one in this filter was expected to log hours this week.</ChartEmpty>
      )}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- hours vs expected
export function HoursVsExpectedCard({ roster }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const rows = useMemo(
    () =>
      [...roster]
        .filter((r) => r.expectedHours > 0)
        .sort((a, b) => (b.deficitHours || 0) - (a.deficitHours || 0) || a.name.localeCompare(b.name))
        .slice(0, 12)
        .map((r) => ({ ...r, label: r.name.split(' ')[0], fullLabel: `${r.name} (${r.empCode})` })),
    [roster]
  );
  return (
    <ChartCard
      title="Hours logged vs expected"
      subtitle="The 12 people furthest short of their expected hours this week."
      actions={<ViewToggle asTable={asTable} onChange={setAsTable} icons={[BarChart3, Table2]} />}
      footer={!asTable && rows.length > 0 && <ChartLegend items={[{ label: 'Logged', color: t.series[0] }, { label: 'Expected', color: t.series[1] }]} />}
    >
      {!rows.length ? (
        <ChartEmpty>No one owed hours this week, so there is nothing to compare.</ChartEmpty>
      ) : asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-xs">
            <caption className="sr-only">Hours logged against expected hours</caption>
            <thead className={tableHead}>
              <tr>
                <th scope="col" className={thCls}>Person</th>
                <th scope="col" className={`${thCls} text-right`}>Logged</th>
                <th scope="col" className={`${thCls} text-right`}>Expected</th>
                <th scope="col" className={`${thCls} text-right`}>Short by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {rows.map((r) => (
                <tr key={r.employeeId} className="text-slate-700 dark:text-slate-200">
                  <td className="px-3 py-2">{r.fullLabel}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtHours(r.totalHoursLogged)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtHours(r.expectedHours)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.deficitHours ? fmtHours(r.deficitHours) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 12, left: -12, bottom: 0 }} barGap={2}>
              <CartesianGrid stroke={t.grid} vertical={false} />
              <XAxis dataKey="label" tick={t.tick} axisLine={false} tickLine={false} interval={0} />
              <YAxis tickFormatter={(v) => `${v}h`} tick={t.tick} axisLine={false} tickLine={false} width={44} />
              <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={(v) => fmtHours(v)} />} />
              <Bar dataKey="totalHoursLogged" name="Logged" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="expectedHours" name="Expected" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- roster
/**
 * Everyone in the filter, worst first. Only flagged people can be selected for a reminder.
 * @param selected Set of employeeIds
 */
export function RosterTable({ rows, lastSubmitted = {}, canRemind, selected, onToggle, onToggleAll, onRemindOne, sendingTo, reminding }) {
  const flaggedIds = rows.filter((r) => !isCompliant(r.status)).map((r) => String(r.employeeId));
  const allOn = flaggedIds.length > 0 && flaggedIds.every((id) => selected.has(id));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1080px] text-xs">
        <caption className="sr-only">Timesheet status for everyone this week</caption>
        <thead className={tableHead}>
          <tr>
            {canRemind && (
              <th scope="col" className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select everyone flagged in this list"
                  checked={allOn}
                  disabled={!flaggedIds.length}
                  onChange={() => onToggleAll(flaggedIds, !allOn)}
                  className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#00C471] focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:cursor-not-allowed dark:border-[#1A3125]"
                />
              </th>
            )}
            <th scope="col" className={`${thCls} ${canRemind ? '' : 'pl-4'}`}>Person</th>
            <th scope="col" className={thCls}>Department</th>
            <th scope="col" className={thCls}>Manager</th>
            <th scope="col" className={thCls}>Status</th>
            <th scope="col" className={`${thCls} w-48`}>Logged of expected</th>
            <th scope="col" className={`${thCls} text-right`}>Short by</th>
            <th scope="col" className={`${thCls} text-right`}>Unsent entries</th>
            <th scope="col" className={thCls}>Last submitted</th>
            {canRemind && <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((emp) => {
            const id = String(emp.employeeId);
            const meta = COMPLIANCE_STATUS[emp.status] || COMPLIANCE_STATUS.nothing_logged;
            const flagged = !isCompliant(emp.status);
            const owed = emp.expectedHours > 0;
            const last = lastSubmitted[id];
            return (
              <tr key={id} className={`transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B] ${selected.has(id) ? 'bg-emerald-50/50 dark:bg-[#00C471]/5' : ''}`}>
                {canRemind && (
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={flagged ? `Select ${emp.name}` : `${emp.name} is compliant, no reminder needed`}
                      checked={selected.has(id)}
                      disabled={!flagged}
                      onChange={() => onToggle(id)}
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#00C471] focus-visible:ring-2 focus-visible:ring-[#00C471]/50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#1A3125]"
                    />
                  </td>
                )}
                <td className={`px-3 py-2.5 ${canRemind ? '' : 'pl-4'}`}>
                  <div className="flex items-center gap-2.5">
                    <Avatar name={emp.name} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">{emp.name}</p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{emp.empCode}</span>
                        {emp.designation && emp.designation !== 'N/A' && ` · ${emp.designation}`}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{emp.department || '—'}</td>
                <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{!emp.manager || emp.manager === 'N/A' ? 'No manager' : emp.manager}</td>
                <td className="px-3 py-2.5">
                  <span title={meta.hint}>
                    <StatusPill status={meta.status}>{meta.label}</StatusPill>
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <p className="mb-1 tabular-nums text-slate-700 dark:text-slate-200">
                    {fmtHours(emp.totalHoursLogged)} <span className="text-slate-400">{owed ? `of ${fmtHours(emp.expectedHours)}` : '· no hours owed'}</span>
                  </p>
                  <Meter
                    value={emp.totalHoursLogged}
                    max={owed ? emp.expectedHours : 1}
                    status={!owed ? 'neutral' : emp.totalHoursLogged >= emp.expectedHours ? 'good' : meta.status === 'critical' ? 'critical' : 'warning'}
                    label={`${emp.name}: ${r2(emp.totalHoursLogged)} of ${r2(emp.expectedHours)} hours`}
                  />
                </td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{emp.deficitHours ? fmtHours(emp.deficitHours) : '—'}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">{emp.unsentEntries || '—'}</td>
                <td className="px-3 py-2.5">
                  {last ? (
                    <>
                      <p className="text-slate-700 dark:text-slate-200">{timeAgo(last)}</p>
                      <p className="text-[11px] text-slate-400">{fmtDate(last)}</p>
                    </>
                  ) : (
                    <span className="text-slate-400">Never</span>
                  )}
                </td>
                {canRemind && (
                  <td className="px-4 py-2.5 text-right">
                    {flagged && (
                      <button type="button" className={`${btn.ghost} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50`} onClick={() => onRemindOne(id)} disabled={reminding} aria-label={`Remind ${emp.name}`}>
                        {sendingTo === id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />} Remind
                      </button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
