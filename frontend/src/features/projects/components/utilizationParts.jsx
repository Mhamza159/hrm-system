/**
 * @file utilizationParts.jsx
 * @description Pieces of the Utilization report: capacity bands, the per-person / per-project / weekly
 * charts, and the people and projects tables. Billable is always series[0], non-billable series[1].
 */

import React, { Fragment, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Avatar } from '../../../components/common/kit.jsx';
import { motionTokens } from '../../../lib/motion.js';
import { Chip } from './projectParts.jsx';
import { ChartLegend } from './timesheetParts.jsx';
import { useChartTheme, foldOther, fmtHours, fmtPct, ChartEmpty, StatusPill, Meter } from './reportKit.jsx';

/** Capacity band from capacityRate (logged ÷ available). Null when there is no capacity to compare */
export const capacityBand = (rate) => {
  if (rate == null) return null;
  if (rate > 100) return { status: 'critical', label: 'Over-booked' };
  if (rate >= 70) return { status: 'good', label: 'Healthy' };
  return { status: 'warning', label: 'Under-used' };
};

export const BAND_LEGEND = [
  { status: 'critical', label: 'Over-booked', detail: 'above 100%' },
  { status: 'good', label: 'Healthy', detail: '70–100%' },
  { status: 'warning', label: 'Under-used', detail: 'below 70%' }
];

export const BILLING_META = {
  hourly: { label: 'Hourly', tone: 'emerald' },
  fixed: { label: 'Fixed price', tone: 'blue' },
  non_billable: { label: 'Non-billable', tone: 'slate' }
};

const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short' });

/** Legend for the two hour series, shared by every chart on the page */
export function HoursLegend() {
  const t = useChartTheme();
  return <ChartLegend items={[{ label: 'Billable', color: t.series[0] }, { label: 'Non-billable', color: t.series[1] }]} />;
}

/** Tooltip: title, the hour series, then extra plain lines (capacity, billing type) */
function DetailTooltip({ active, payload, extra }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="min-w-[12rem] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      <p className="mb-1 font-semibold text-slate-900 dark:text-white">{row.fullLabel || row.label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="tabular-nums text-slate-900 dark:text-white">{fmtHours(p.value)}</span>
        </p>
      ))}
      {extra?.(row).map(([k, v]) => (
        <p key={k} className="flex items-center justify-between gap-4 mt-1 border-t border-slate-100 pt-1 dark:border-[#1A3125]">
          <span className="text-slate-500 dark:text-slate-400">{k}</span>
          <span className="tabular-nums text-slate-900 dark:text-white">{v}</span>
        </p>
      ))}
    </div>
  );
}

/** Horizontal stacked billable / non-billable bars, one row per label */
function StackedHBars({ data, extra, ariaLabel }) {
  const t = useChartTheme();
  return (
    <div style={{ height: Math.max(160, data.length * 30 + 40) }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis type="number" tick={t.tick} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}h`} />
          <YAxis type="category" dataKey="label" tick={t.tick} axisLine={false} tickLine={false} width={110} interval={0} />
          <Tooltip cursor={{ fill: t.cursor }} content={<DetailTooltip extra={extra} />} />
          <Bar dataKey="billable" name="Billable" stackId="h" fill={t.series[0]} maxBarSize={20} />
          <Bar dataKey="nonBillable" name="Non-billable" stackId="h" fill={t.series[1]} radius={[0, 4, 4, 0]} maxBarSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PersonHoursChart({ rows, max = 15 }) {
  if (!rows.length) return <ChartEmpty>No approved hours in this period. Try a wider date range.</ChartEmpty>;
  const data = rows.slice(0, max).map((r) => ({
    label: r.name || 'Unknown',
    fullLabel: `${r.name || 'Unknown'} (${r.empCode || '—'})`,
    billable: r.billableHours,
    nonBillable: r.nonBillableHours,
    capacityHours: r.capacityHours,
    capacityRate: r.capacityRate
  }));
  return (
    <StackedHBars
      data={data}
      ariaLabel="Approved billable and non-billable hours per person"
      extra={(r) => [
        ['Available hours', fmtHours(r.capacityHours)],
        ['Capacity used', fmtPct(r.capacityRate)]
      ]}
    />
  );
}

export function ProjectHoursChart({ projects, max = 10 }) {
  if (!projects.length) return <ChartEmpty>No project hours yet. Hours show here once timesheets are approved.</ChartEmpty>;
  const data = foldOther(projects, 'totalHours', max, 'Other projects', ['totalHours', 'billableHours', 'nonBillableHours']).map((p) => ({
    label: p.name,
    fullLabel: p.isOther ? p.name : `${p.name} (${p.code || '—'})`,
    billable: p.billableHours,
    nonBillable: p.nonBillableHours,
    billingType: p.isOther ? 'Mixed' : BILLING_META[p.billingType]?.label || '—'
  }));
  return <StackedHBars data={data} ariaLabel="Approved hours by project" extra={(r) => [['Billing type', r.billingType]]} />;
}

export function TrendChart({ trend }) {
  const t = useChartTheme();
  if (!trend.length) return <ChartEmpty>No approved hours to chart for these weeks.</ChartEmpty>;
  const data = trend.map((w) => ({ label: shortDate(w.weekStartDate), fullLabel: `Week of ${shortDate(w.weekStartDate)}`, billable: w.billableHours, nonBillable: w.nonBillableHours }));
  return (
    <div className="h-64" role="img" aria-label="Approved billable and non-billable hours per week">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={t.tick} axisLine={false} tickLine={false} />
          <YAxis tick={t.tick} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => `${v}h`} />
          <Tooltip cursor={{ stroke: t.grid }} content={<DetailTooltip />} />
          <Area type="monotone" dataKey="billable" name="Billable" stackId="w" stroke={t.series[0]} fill={t.series[0]} fillOpacity={0.25} strokeWidth={2} />
          <Area type="monotone" dataKey="nonBillable" name="Non-billable" stackId="w" stroke={t.series[1]} fill={t.series[1]} fillOpacity={0.25} strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const th = 'px-3 py-2.5 font-semibold';
const td = 'px-3 py-2.5 tabular-nums text-slate-700 dark:text-slate-200';
const headCls = 'bg-slate-50/70 text-xs text-slate-500 dark:bg-[#0A110D] dark:text-slate-400';

export function TrendTable({ trend }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-xs">
        <caption className="sr-only">Approved hours per week</caption>
        <thead className={headCls}>
          <tr>
            <th scope="col" className={`${th} text-left`}>Week of</th>
            <th scope="col" className={`${th} text-right`}>Billable</th>
            <th scope="col" className={`${th} text-right`}>Non-billable</th>
            <th scope="col" className={`${th} text-right`}>Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {trend.map((w) => (
            <tr key={String(w.weekStartDate)}>
              <td className={td}>{shortDate(w.weekStartDate)}</td>
              <td className={`${td} text-right`}>{fmtHours(w.billableHours)}</td>
              <td className={`${td} text-right`}>{fmtHours(w.nonBillableHours)}</td>
              <td className={`${td} text-right font-semibold`}>{fmtHours(w.billableHours + w.nonBillableHours)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One person's projects as share-of-their-hours bars */
function ProjectSplit({ person }) {
  const t = useChartTheme();
  if (!person.projects?.length) return <p className="text-xs text-slate-500 dark:text-slate-400">No project detail.</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {person.projects.map((p) => {
        const share = person.totalHours ? (p.hours / person.totalHours) * 100 : 0;
        return (
          <li key={String(p.projectId) + p.name} className="min-w-0">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="truncate text-slate-700 dark:text-slate-200">{p.name}</span>
              <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white">{fmtHours(p.hours)}</span> · {fmtPct(share)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
              <div className="h-full rounded-full" style={{ width: `${share}%`, background: t.series[0] }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PeopleTable({ rows }) {
  const [open, setOpen] = useState(null);
  const reduce = useReducedMotion();
  if (!rows.length) return <ChartEmpty>No one has approved hours in this period.</ChartEmpty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-xs">
        <caption className="sr-only">Utilization by person. Expand a row to see their projects.</caption>
        <thead className={headCls}>
          <tr>
            <th scope="col" className={`${th} pl-5 text-left`}>Person</th>
            <th scope="col" className={`${th} text-right`}>Approved</th>
            <th scope="col" className={`${th} text-right`}>Billable</th>
            <th scope="col" className={`${th} text-right`}>Non-billable</th>
            <th scope="col" className={`${th} text-right`}>Billable share</th>
            <th scope="col" className={`${th} text-right`}>Available</th>
            <th scope="col" className={`${th} w-56 pr-5 text-left`}>Capacity used</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {rows.map((r) => {
            const key = String(r.employeeId || r.name);
            const isOpen = open === key;
            const band = capacityBand(r.capacityRate);
            return (
              <Fragment key={key}>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-[#13221B]">
                  <td className="py-2.5 pl-5 pr-3">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : key)}
                      className="flex items-center gap-2.5 rounded-lg text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]"
                    >
                      <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                      <Avatar name={r.name} size="sm" />
                      <span>
                        <span className="block font-semibold text-slate-900 dark:text-white">{r.name || 'Unknown'}</span>
                        <span className="block font-mono text-[11px] text-slate-400">{r.empCode || '—'}</span>
                      </span>
                    </button>
                  </td>
                  <td className={`${td} text-right font-semibold text-slate-900 dark:text-white`}>{fmtHours(r.totalHours)}</td>
                  <td className={`${td} text-right`}>{fmtHours(r.billableHours)}</td>
                  <td className={`${td} text-right`}>{fmtHours(r.nonBillableHours)}</td>
                  <td className={`${td} text-right`}>{fmtPct(r.utilizationRate)}</td>
                  <td className={`${td} text-right`}>{fmtHours(r.capacityHours)}</td>
                  <td className="py-2.5 pl-3 pr-5">
                    {band ? (
                      <div className="flex items-center gap-2">
                        <div className="w-20"><Meter value={r.capacityRate} status={band.status} label={`${r.name} capacity used`} /></div>
                        <span className="w-10 text-right tabular-nums text-slate-700 dark:text-slate-200">{fmtPct(r.capacityRate)}</span>
                        <StatusPill status={band.status}>{band.label}</StatusPill>
                      </div>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">{r.capacityHours === 0 ? 'On leave or holiday all period' : 'Needs a date range'}</span>
                    )}
                  </td>
                </tr>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <tr>
                      <td colSpan={7} className="bg-slate-50/60 p-0 dark:bg-[#0A110D]">
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: reduce ? motionTokens.duration.instant : motionTokens.duration.normal, ease: motionTokens.easing.smooth }}
                          className="overflow-hidden"
                        >
                          <div className="px-5 py-3">
                            <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Where {r.name?.split(' ')[0] || 'their'}&apos;s hours went</p>
                            <ProjectSplit person={r} />
                          </div>
                        </motion.div>
                      </td>
                    </tr>
                  )}
                </AnimatePresence>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ProjectsTable({ projects, totalHours }) {
  if (!projects.length) return <ChartEmpty>No project hours in this period.</ChartEmpty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-xs">
        <caption className="sr-only">Approved hours by project</caption>
        <thead className={headCls}>
          <tr>
            <th scope="col" className={`${th} pl-5 text-left`}>Project</th>
            <th scope="col" className={`${th} text-left`}>Billing</th>
            <th scope="col" className={`${th} text-right`}>Billable</th>
            <th scope="col" className={`${th} text-right`}>Non-billable</th>
            <th scope="col" className={`${th} text-right`}>Total</th>
            <th scope="col" className={`${th} pr-5 text-right`}>Share of all hours</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {projects.map((p) => (
            <tr key={String(p.projectId) + p.name} className="hover:bg-slate-50/70 dark:hover:bg-[#13221B]">
              <td className="py-2.5 pl-5 pr-3">
                <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                <p className="font-mono text-[11px] text-slate-400">{p.code || '—'}</p>
              </td>
              <td className="px-3 py-2.5">{p.billingType ? <Chip meta={BILLING_META[p.billingType] || { label: p.billingType, tone: 'slate' }} /> : '—'}</td>
              <td className={`${td} text-right`}>{fmtHours(p.billableHours)}</td>
              <td className={`${td} text-right`}>{fmtHours(p.nonBillableHours)}</td>
              <td className={`${td} text-right font-semibold text-slate-900 dark:text-white`}>{fmtHours(p.totalHours)}</td>
              <td className={`${td} pr-5 text-right`}>{totalHours ? fmtPct((p.totalHours / totalHours) * 100) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
