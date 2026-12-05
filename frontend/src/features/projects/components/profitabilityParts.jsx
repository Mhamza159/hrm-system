/**
 * @file profitabilityParts.jsx
 * @description Pieces of the project profitability report: profit state, revenue explanation,
 * charts (revenue vs cost, profit diverging bar, monthly trend, burn vs progress), project cards,
 * project table and the project detail dialog. Every number comes from the profitability report rows.
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Cell, ComposedChart, Area, Line
} from 'recharts';
import { BarChart3, Table2, CircleDollarSign, Users, CalendarDays, Info } from 'lucide-react';
import { Dialog, Avatar, cardCls, compact } from '../../../components/common/kit.jsx';
import { staggerItem, springs } from '../../../lib/motion.js';
import { Chip, PROJECT_STATUS, tabBarCls, tabCls } from './projectParts.jsx';
import { ViewToggle, ChartTooltip, ChartLegend, todayIso } from './timesheetParts.jsx';
import { ChartCard, ChartEmpty, Meter, StatusPill, useChartTheme, fmtHours, fmtPct, fmtMoney, fmtMoneyFull } from './reportKit.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');

// ----------------------------------------------------------------- data helpers
export const BILLING = {
  hourly: { label: 'Hourly', tone: 'blue' },
  fixed: { label: 'Fixed price', tone: 'violet' },
  non_billable: { label: 'Non-billable', tone: 'slate' }
};

/** Profit state labels (status colour always ships with this text) */
export const STATE = {
  profit: { status: 'good', label: 'Profit' },
  loss: { status: 'critical', label: 'Loss' },
  even: { status: 'warning', label: 'Break-even' },
  none: { status: 'neutral', label: 'No activity' },
  foreign: { status: 'neutral', label: 'Other currency' }
};

export const isPkr = (p) => p.marginComparable !== false;

export function profitState(p) {
  if (!(p.totalLoggedHours > 0) && !(p.totalRevenuePaisa > 0)) return 'none';
  if (!isPkr(p)) return 'foreign';
  if (p.grossProfitPaisa > 0) return 'profit';
  if (p.grossProfitPaisa < 0) return 'loss';
  return 'even';
}

/** PKR projects first by profit (losses last), then other currencies, then idle projects */
export const byProfit = (a, b) => {
  const rank = (p) => ({ none: 2, foreign: 1 })[profitState(p)] || 0;
  return rank(a) - rank(b) || (b.grossProfitPaisa || 0) - (a.grossProfitPaisa || 0);
};

/** One line saying where the revenue figure comes from */
export function revenueLine(p) {
  if (p.billingType === 'hourly') {
    if (!(p.totalBillableHours > 0)) return 'Hourly: no approved billable hours yet, so no revenue';
    const rate = p.totalRevenuePaisa / p.totalBillableHours;
    return `Hourly: ${fmtHours(p.totalBillableHours)} approved billable × avg ${fmtMoneyFull(rate, p.currency)}/h`;
  }
  if (p.billingType === 'fixed') {
    if (!(p.budgetPaisa > 0)) return 'Fixed: no contract value set, so no revenue';
    return `Fixed: ${fmtPct(p.progress)} progress of ${fmtMoney(p.budgetPaisa, p.currency)} contract`;
  }
  return 'Non-billable: internal, no revenue';
}

/** Budget burn colour: over budget is critical; a fixed project burning ahead of its progress is a warning */
export function burnStatus(p) {
  const b = p.budgetBurnPercentage;
  if (b == null) return 'neutral';
  if (b > 100) return 'critical';
  if (b >= 80 || (p.billingType === 'fixed' && b > (p.progress || 0))) return 'warning';
  return 'good';
}

export const monthLabel = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Date presets ending today (Karachi time) */
export function presetRange(key) {
  const today = todayIso();
  const [y, m] = today.split('-').map(Number);
  const pad = (n) => String(n).padStart(2, '0');
  if (key === 'month') return { from: `${y}-${pad(m)}-01`, to: today };
  if (key === 'quarter') return { from: `${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`, to: today };
  if (key === 'year') return { from: `${y}-01-01`, to: today };
  return { from: '', to: '' };
}
export const PRESETS = [
  ['month', 'This month'],
  ['quarter', 'This quarter'],
  ['year', 'This year'],
  ['all', 'All time']
];

// ----------------------------------------------------------------- shared chart bits
const th = 'px-3 py-2.5 font-semibold';
const td = 'px-3 py-2.5 tabular-nums';
const theadCls = 'bg-slate-50/70 text-slate-500 dark:bg-[#0A110D] dark:text-slate-400';
const rowCls = 'hover:bg-slate-50/70 dark:hover:bg-[#13221B]';
const moneyTip = (v) => fmtMoneyFull(v);
const pctTip = (v) => fmtPct(v);

function Axes({ t, x, y, vertical }) {
  return (
    <>
      <CartesianGrid vertical={!!vertical} horizontal={!vertical} stroke={t.grid} strokeDasharray="3 3" />
      <XAxis tick={t.tick} axisLine={false} tickLine={false} {...x} />
      <YAxis tick={t.tick} axisLine={false} tickLine={false} {...y} />
    </>
  );
}

function TableWrap({ caption, minW = 'min-w-[640px]', children }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-xs', minW)}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

const profitCls = (v) => (v < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-white');

// ----------------------------------------------------------------- page charts
/** Grouped revenue vs labour cost bars, PKR projects, top 10 by activity */
export function RevenueCostChart({ projects }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const rows = projects
    .filter((p) => isPkr(p) && (p.totalRevenuePaisa || p.totalLaborCostPaisa))
    .sort((a, b) => b.totalRevenuePaisa + b.totalLaborCostPaisa - (a.totalRevenuePaisa + a.totalLaborCostPaisa))
    .slice(0, 10)
    .map((p) => ({ label: p.projectCode, fullLabel: `${p.projectCode} · ${p.projectName}`, revenue: p.totalRevenuePaisa, cost: p.totalLaborCostPaisa }));
  return (
    <ChartShell
      title="Revenue vs labour cost"
      subtitle="PKR projects, top 10 by size. A cost bar taller than its revenue bar is a loss."
      asTable={asTable}
      setAsTable={setAsTable}
      empty={!rows.length && 'No PKR revenue or cost in this period. Try a wider date range.'}
      legend={[{ label: 'Revenue', color: t.series[0] }, { label: 'Labour cost', color: t.series[1] }]}
      table={
        <TableWrap caption="Revenue and labour cost per project" minW="min-w-[420px]">
          <thead className={theadCls}><tr><th scope="col" className={cn(th, 'text-left')}>Project</th><th scope="col" className={cn(th, 'text-right')}>Revenue</th><th scope="col" className={cn(th, 'text-right')}>Labour cost</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((r) => (
              <tr key={r.fullLabel} className={rowCls}><td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{r.fullLabel}</td><td className={cn(td, 'text-right text-slate-900 dark:text-white')}>{fmtMoneyFull(r.revenue)}</td><td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtMoneyFull(r.cost)}</td></tr>
            ))}
          </tbody>
        </TableWrap>
      }
    >
      <div className="h-72" role="img" aria-label="Revenue and labour cost per project in PKR">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <Axes t={t} x={{ dataKey: 'label', interval: 0 }} y={{ width: 52, tickFormatter: compact }} />
            <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={moneyTip} />} />
            <Bar dataKey="revenue" name="Revenue" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="cost" name="Labour cost" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartShell>
  );
}

/** Horizontal diverging bar: profit right in green, loss left in rose, each labelled */
export function ProfitChart({ projects }) {
  const t = useChartTheme();
  const rows = projects
    .filter((p) => ['profit', 'loss', 'even'].includes(profitState(p)))
    .sort((a, b) => b.grossProfitPaisa - a.grossProfitPaisa)
    .slice(0, 12)
    .map((p) => ({ label: p.projectCode, fullLabel: `${p.projectCode} · ${p.projectName}`, profit: p.grossProfitPaisa }));
  const label = ({ x, y, width, height, value }) => {
    const left = Math.min(x, x + width);
    const right = Math.max(x, x + width);
    const pos = value >= 0;
    return (
      <text x={pos ? right + 4 : left - 4} y={y + height / 2} dy={4} textAnchor={pos ? 'start' : 'end'} fontSize={11} fill={t.tick.fill}>
        {`${value < 0 ? '−' : ''}${compact(Math.abs(value))}`}
      </text>
    );
  };
  return (
    <ChartShell
      title="Profit or loss per project"
      subtitle="PKR projects with activity. Right of the line made money, left of it lost money."
      empty={!rows.length && 'No PKR project has revenue or cost in this period yet.'}
      legend={[{ label: 'Profit', color: t.status('good') }, { label: 'Loss', color: t.status('critical') }]}
    >
      <div style={{ height: Math.max(160, rows.length * 30 + 30) }} role="img" aria-label="Gross profit or loss per project in PKR">
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 48, left: 48, bottom: 0 }}>
            <Axes
              t={t}
              vertical
              x={{ type: 'number', tickFormatter: compact, domain: [(m) => Math.min(0, m * 1.2), (m) => Math.max(0, m * 1.2)] }}
              y={{ type: 'category', dataKey: 'label', width: 64 }}
            />
            <ReferenceLine x={0} stroke={t.axis} />
            <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={moneyTip} />} />
            <Bar dataKey="profit" name="Gross profit" maxBarSize={18} radius={4} label={label}>
              {rows.map((r) => <Cell key={r.fullLabel} fill={t.status(r.profit < 0 ? 'critical' : 'good')} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartShell>
  );
}

/** Month-by-month revenue, cost and profit summed over PKR projects */
export function MonthlyTrendChart({ projects }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const map = new Map();
  for (const p of projects.filter(isPkr)) {
    for (const mo of p.monthly || []) {
      const r = map.get(mo.month) || { month: mo.month, revenue: 0, cost: 0, hours: 0 };
      r.revenue += mo.revenuePaisa || 0;
      r.cost += mo.costPaisa || 0;
      r.hours += mo.hours || 0;
      map.set(mo.month, r);
    }
  }
  const rows = [...map.values()].sort((a, b) => a.month.localeCompare(b.month)).map((r) => ({ ...r, label: monthLabel(r.month), profit: r.revenue - r.cost }));
  return (
    <ChartShell
      title="Monthly trend"
      subtitle="Revenue, labour cost and profit per month, PKR projects. Fixed-price revenue is spread by each month's hours."
      asTable={asTable}
      setAsTable={setAsTable}
      empty={!rows.length && 'No approved hours in this period, so there is no monthly trend yet.'}
      legend={[{ label: 'Revenue', color: t.series[0] }, { label: 'Labour cost', color: t.series[1] }, { label: 'Profit', color: t.series[2] }]}
      table={<MonthTable rows={rows} />}
    >
      <div className="h-72" role="img" aria-label="Monthly revenue, labour cost and profit in PKR">
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <Axes t={t} x={{ dataKey: 'label' }} y={{ width: 52, tickFormatter: compact }} />
            <ReferenceLine y={0} stroke={t.axis} />
            <Tooltip cursor={{ stroke: t.grid }} content={<ChartTooltip format={moneyTip} />} />
            <Area type="monotone" dataKey="revenue" name="Revenue" stroke={t.series[0]} fill={t.series[0]} fillOpacity={0.12} strokeWidth={2} />
            <Area type="monotone" dataKey="cost" name="Labour cost" stroke={t.series[1]} fill={t.series[1]} fillOpacity={0.08} strokeWidth={2} />
            <Line type="monotone" dataKey="profit" name="Profit" stroke={t.series[2]} strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartShell>
  );
}

function MonthTable({ rows, currency = 'PKR', comparable = true }) {
  return (
    <TableWrap caption="Monthly revenue and labour cost" minW="min-w-[520px]">
      <thead className={theadCls}>
        <tr>
          <th scope="col" className={cn(th, 'text-left')}>Month</th>
          <th scope="col" className={cn(th, 'text-right')}>Hours</th>
          <th scope="col" className={cn(th, 'text-right')}>Revenue</th>
          <th scope="col" className={cn(th, 'text-right')}>Labour cost</th>
          <th scope="col" className={cn(th, 'text-right')}>Profit</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
        {rows.map((r) => (
          <tr key={r.month} className={rowCls}>
            <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{r.label}</td>
            <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtHours(r.hours)}</td>
            <td className={cn(td, 'text-right text-slate-900 dark:text-white')}>{fmtMoneyFull(r.revenue, currency)}</td>
            <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtMoneyFull(r.cost)}</td>
            <td className={cn(td, 'text-right font-semibold', comparable ? profitCls(r.profit) : 'text-slate-400')}>{comparable ? fmtMoneyFull(r.profit) : 'Not comparable'}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

/** Fixed-price projects: how much budget is used against how much work is done */
export function BurnProgressChart({ projects }) {
  const t = useChartTheme();
  const [asTable, setAsTable] = useState(false);
  const rows = projects
    .filter((p) => p.billingType === 'fixed' && p.budgetBurnPercentage != null)
    .sort((a, b) => b.budgetBurnPercentage - (b.progress || 0) - (a.budgetBurnPercentage - (a.progress || 0)))
    .slice(0, 10)
    .map((p) => ({ label: p.projectCode, fullLabel: `${p.projectCode} · ${p.projectName}`, burn: p.budgetBurnPercentage, progress: p.progress || 0 }));
  return (
    <ChartShell
      title="Budget burn vs progress"
      subtitle="Fixed-price PKR projects. Burn ahead of progress means the budget is running out faster than the work."
      asTable={asTable}
      setAsTable={setAsTable}
      empty={!rows.length && 'No fixed-price PKR project with a budget in this view.'}
      legend={[{ label: 'Work done (progress)', color: t.series[0] }, { label: 'Budget used by labour cost', color: t.series[1] }]}
      table={
        <TableWrap caption="Budget burn and progress per fixed-price project" minW="min-w-[420px]">
          <thead className={theadCls}><tr><th scope="col" className={cn(th, 'text-left')}>Project</th><th scope="col" className={cn(th, 'text-right')}>Progress</th><th scope="col" className={cn(th, 'text-right')}>Budget used</th><th scope="col" className={cn(th, 'text-left')}>Reading</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((r) => (
              <tr key={r.fullLabel} className={rowCls}>
                <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">{r.fullLabel}</td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtPct(r.progress)}</td>
                <td className={cn(td, 'text-right text-slate-900 dark:text-white')}>{fmtPct(r.burn)}</td>
                <td className="px-3 py-2.5">{r.burn > r.progress ? <StatusPill status="warning">Burn ahead</StatusPill> : <StatusPill status="good">On track</StatusPill>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      }
    >
      <div className="h-64" role="img" aria-label="Budget burn and progress per fixed-price project, in percent">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <Axes t={t} x={{ dataKey: 'label', interval: 0 }} y={{ width: 40, tickFormatter: (v) => `${v}%`, domain: [0, (m) => Math.max(100, Math.ceil(m / 10) * 10)] }} />
            <ReferenceLine y={100} stroke={t.axis} strokeDasharray="4 4" />
            <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={pctTip} />} />
            <Bar dataKey="progress" name="Progress" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="burn" name="Budget used" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartShell>
  );
}

/** Chart panel with optional table toggle, empty state and legend */
function ChartShell({ title, subtitle, asTable, setAsTable, table, empty, legend, children }) {
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      actions={table && setAsTable && !empty ? <ViewToggle asTable={asTable} onChange={setAsTable} icons={[BarChart3, Table2]} /> : null}
      footer={!empty && !asTable && legend ? <ChartLegend items={legend} /> : null}
    >
      {empty ? <ChartEmpty>{empty}</ChartEmpty> : asTable ? table : children}
    </ChartCard>
  );
}

// ----------------------------------------------------------------- project list
function Money({ label, children, cls = 'text-slate-900 dark:text-white' }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className={cn('truncate text-sm font-semibold tabular-nums', cls)}>{children}</p>
    </div>
  );
}

export function ProjectCard({ p, onOpen }) {
  const reduce = useReducedMotion();
  const s = STATE[profitState(p)];
  const pkr = isPkr(p);
  return (
    <motion.li variants={staggerItem(reduce)}>
      <motion.button
        type="button"
        onClick={() => onOpen(p)}
        whileHover={reduce ? undefined : { y: -2 }}
        transition={springs.snappy}
        className={cn(
          cardCls,
          'flex h-full w-full cursor-pointer flex-col gap-3 p-4 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50',
          s.status === 'critical' && 'border-l-4 border-l-rose-500 dark:border-l-rose-400'
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{p.projectName}</p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400"><span className="font-mono">{p.projectCode}</span> · {p.client}</p>
          </div>
          <StatusPill status={s.status}>{s.label}</StatusPill>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip meta={BILLING[p.billingType]} />
          {PROJECT_STATUS[p.status] && <Chip meta={PROJECT_STATUS[p.status]} />}
          {!pkr && <Chip meta={{ label: p.currency, tone: 'amber' }} />}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
          <Money label="Revenue">{fmtMoney(p.totalRevenuePaisa, p.currency)}</Money>
          <Money label="Cost" cls="text-slate-700 dark:text-slate-200">{fmtMoney(p.totalLaborCostPaisa)}</Money>
          <Money label="Profit" cls={pkr ? profitCls(p.grossProfitPaisa) : 'text-slate-400'}>{pkr ? fmtMoney(p.grossProfitPaisa) : '—'}</Money>
          <Money label="Margin" cls={pkr ? profitCls(p.profitMarginPercentage) : 'text-slate-400'}>{pkr && p.totalRevenuePaisa > 0 ? fmtPct(p.profitMarginPercentage) : '—'}</Money>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">{revenueLine(p)}</p>
        {!pkr && <p className="text-[11px] text-amber-700 dark:text-amber-300">Margin not comparable: costs are in PKR</p>}
        <div className="mt-auto space-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
          <div className="flex justify-between gap-2">
            <span>Hours (billable / total)</span>
            <span className="tabular-nums text-slate-700 dark:text-slate-200">{fmtHours(p.totalBillableHours)} / {fmtHours(p.totalLoggedHours)}</span>
          </div>
          <div>
            <div className="mb-1 flex justify-between gap-2">
              <span>Budget {p.budgetPaisa > 0 ? fmtMoney(p.budgetPaisa, p.currency) : 'not set'}</span>
              <span className="tabular-nums text-slate-700 dark:text-slate-200">{p.budgetBurnPercentage != null ? `${fmtPct(p.budgetBurnPercentage)} used` : '—'}</span>
            </div>
            {p.budgetBurnPercentage != null && <Meter value={p.budgetBurnPercentage} status={burnStatus(p)} label={`${p.projectCode} budget used`} />}
          </div>
          <div>
            <div className="mb-1 flex justify-between gap-2"><span>Progress</span><span className="tabular-nums text-slate-700 dark:text-slate-200">{fmtPct(p.progress)}</span></div>
            <Meter value={p.progress || 0} status="neutral" label={`${p.projectCode} progress`} />
          </div>
        </div>
      </motion.button>
    </motion.li>
  );
}

export function ProjectTable({ projects, onOpen }) {
  return (
    <div className={cn(cardCls, 'overflow-hidden')}>
      <TableWrap caption="Profitability by project" minW="min-w-[980px]">
        <thead className={theadCls}>
          <tr>
            <th scope="col" className={cn(th, 'pl-5 text-left')}>Project</th>
            <th scope="col" className={cn(th, 'text-left')}>Billing</th>
            <th scope="col" className={cn(th, 'text-left')}>Result</th>
            <th scope="col" className={cn(th, 'text-right')}>Hours</th>
            <th scope="col" className={cn(th, 'text-right')}>Revenue</th>
            <th scope="col" className={cn(th, 'text-right')}>Labour cost</th>
            <th scope="col" className={cn(th, 'text-right')}>Profit</th>
            <th scope="col" className={cn(th, 'text-right')}>Margin</th>
            <th scope="col" className={cn(th, 'w-40 pr-5 text-left')}>Budget used</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {projects.map((p) => {
            const s = STATE[profitState(p)];
            const pkr = isPkr(p);
            return (
              <tr key={p.projectId} className={rowCls}>
                <td className="py-2.5 pl-5 pr-3">
                  <button type="button" onClick={() => onOpen(p)} className="cursor-pointer rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50">
                    <span className="block font-semibold text-slate-900 hover:text-[#049856] dark:text-white dark:hover:text-emerald-300">{p.projectName}</span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400"><span className="font-mono">{p.projectCode}</span> · {p.client}</span>
                  </button>
                </td>
                <td className="px-3 py-2.5">
                  <Chip meta={BILLING[p.billingType]} />
                  <span className="mt-1 block max-w-[220px] text-[11px] text-slate-500 dark:text-slate-400">{revenueLine(p)}</span>
                </td>
                <td className="px-3 py-2.5"><StatusPill status={s.status}>{s.label}</StatusPill></td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtHours(p.totalBillableHours)} <span className="text-slate-400">/ {fmtHours(p.totalLoggedHours)}</span></td>
                <td className={cn(td, 'text-right text-slate-900 dark:text-white')}>{fmtMoneyFull(p.totalRevenuePaisa, p.currency)}</td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtMoneyFull(p.totalLaborCostPaisa)}</td>
                <td className={cn(td, 'text-right font-semibold', pkr ? profitCls(p.grossProfitPaisa) : 'text-slate-400')}>{pkr ? fmtMoneyFull(p.grossProfitPaisa) : '—'}</td>
                <td className={cn(td, 'text-right', pkr ? profitCls(p.profitMarginPercentage) : 'text-slate-400')}>
                  {pkr ? (p.totalRevenuePaisa > 0 ? fmtPct(p.profitMarginPercentage) : '—') : <span title="Costs are in PKR">Not comparable</span>}
                </td>
                <td className="py-2.5 pl-3 pr-5">
                  {p.budgetBurnPercentage != null ? (
                    <div className="flex items-center gap-2">
                      <Meter value={p.budgetBurnPercentage} status={burnStatus(p)} label={`${p.projectCode} budget used`} />
                      <span className="w-11 text-right tabular-nums text-slate-700 dark:text-slate-200">{fmtPct(p.budgetBurnPercentage)}</span>
                    </div>
                  ) : (
                    <span className="text-slate-400">{pkr ? 'No budget set' : '—'}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </div>
  );
}

// ----------------------------------------------------------------- detail dialog
const TABS = [
  ['overview', 'Overview', CircleDollarSign],
  ['team', 'Team cost', Users],
  ['monthly', 'Monthly', CalendarDays]
];

export function ProjectDetailDialog({ project, onClose }) {
  const [tab, setTab] = useState('overview');
  const p = project;
  const s = p ? STATE[profitState(p)] : null;
  return (
    <Dialog
      open={!!p}
      onClose={onClose}
      title={p?.projectName || ''}
      subtitle={p && <span className="flex flex-wrap items-center gap-1.5"><span className="font-mono">{p.projectCode}</span> · {p.client} <Chip meta={BILLING[p.billingType]} /> <StatusPill status={s.status}>{s.label}</StatusPill></span>}
      icon={CircleDollarSign}
      width="max-w-4xl"
      height="h-[85vh]"
    >
      {p && (
        <div className="space-y-5">
          <div className={tabBarCls} role="tablist" aria-label="Project detail">
            {TABS.map(([k, l, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tabCls(tab === k)} onClick={() => setTab(k)}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {l}
              </button>
            ))}
          </div>
          {tab === 'overview' && <OverviewTab p={p} />}
          {tab === 'team' && <TeamTab p={p} />}
          {tab === 'monthly' && <MonthlyTab p={p} />}
        </div>
      )}
    </Dialog>
  );
}

function Fact({ label, value, explain, cls }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1A3125] dark:bg-[#0A110D]">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className={cn('text-lg font-bold tabular-nums', cls || 'text-slate-900 dark:text-white')}>{value}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{explain}</p>
    </div>
  );
}

function OverviewTab({ p }) {
  const t = useChartTheme();
  const reduce = useReducedMotion();
  const pkr = isPkr(p);
  const profit = p.grossProfitPaisa;
  const max = Math.max(p.totalRevenuePaisa, p.totalLaborCostPaisa, 1);
  const bars = [
    { label: 'Revenue', value: p.totalRevenuePaisa, color: t.series[0], text: fmtMoneyFull(p.totalRevenuePaisa, p.currency) },
    { label: 'Labour cost', value: p.totalLaborCostPaisa, color: t.series[1], text: fmtMoneyFull(p.totalLaborCostPaisa) },
    ...(pkr ? [{ label: profit < 0 ? 'Loss' : 'Profit', value: Math.abs(profit), color: t.status(profit < 0 ? 'critical' : 'good'), text: fmtMoneyFull(profit) }] : [])
  ];
  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">From revenue to profit</h3>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{pkr ? 'What the project earned, what the team cost, and what is left.' : 'Revenue and cost are in different currencies, so they cannot be subtracted.'}</p>
        <ul className="space-y-2.5">
          {bars.map((b) => (
            <li key={b.label} className="grid grid-cols-[90px_1fr_auto] items-center gap-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">{b.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]">
                <motion.span className="block h-full origin-left rounded-full" style={{ width: `${(b.value / max) * 100}%`, background: b.color }} initial={{ scaleX: reduce ? 1 : 0 }} animate={{ scaleX: 1 }} transition={reduce ? { duration: 0 } : springs.gentle} />
              </span>
              <span className={cn('tabular-nums font-semibold', b.label === 'Loss' ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-white')}>{b.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Revenue" value={fmtMoneyFull(p.totalRevenuePaisa, p.currency)} explain={revenueLine(p)} />
        <Fact label="Labour cost" value={fmtMoneyFull(p.totalLaborCostPaisa)} explain={`${fmtHours(p.totalLoggedHours)} approved × each person's basic salary ÷ 176 h. Always in PKR.`} />
        <Fact
          label="Gross profit"
          value={pkr ? fmtMoneyFull(profit) : '—'}
          cls={pkr ? profitCls(profit) : 'text-slate-400'}
          explain={pkr ? 'Revenue minus labour cost.' : 'Margin not comparable: costs are in PKR.'}
        />
        <Fact
          label="Margin"
          value={pkr && p.totalRevenuePaisa > 0 ? fmtPct(p.profitMarginPercentage) : '—'}
          cls={pkr ? profitCls(p.profitMarginPercentage) : 'text-slate-400'}
          explain={pkr ? (p.totalRevenuePaisa > 0 ? 'Profit ÷ revenue: how much of each rupee earned is kept.' : 'No revenue, so there is no margin.') : 'Not comparable across currencies.'}
        />
        <Fact label="Hours" value={`${fmtHours(p.totalBillableHours)} / ${fmtHours(p.totalLoggedHours)}`} explain="Billable out of total approved hours. Draft, submitted and rejected hours are left out." />
        <Fact
          label="Budget used"
          value={p.budgetBurnPercentage != null ? fmtPct(p.budgetBurnPercentage) : '—'}
          explain={p.budgetBurnPercentage != null ? `Labour cost against a budget of ${fmtMoneyFull(p.budgetPaisa, p.currency)}. Progress is ${fmtPct(p.progress)}.` : p.budgetPaisa > 0 ? 'Budget is in another currency, so burn is not comparable.' : 'No budget set on this project.'}
        />
      </div>
      {p.budgetBurnPercentage != null && <Meter value={p.budgetBurnPercentage} status={burnStatus(p)} label="Budget used" />}
    </div>
  );
}

function TeamTab({ p }) {
  const t = useChartTheme();
  const members = p.members || [];
  const total = p.totalLaborCostPaisa || 0;
  if (!members.length) return <ChartEmpty>No approved hours on this project in this period, so there is no team cost yet.</ChartEmpty>;
  const chart = [...members].sort((a, b) => b.costPaisa - a.costPaisa).slice(0, 10).map((m) => ({ label: m.name, cost: m.costPaisa }));
  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Labour cost by person</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">Approved hours × that person's basic salary ÷ 176 h, in PKR.</p>
        <div style={{ height: Math.max(140, chart.length * 30 + 30) }} role="img" aria-label="Labour cost per team member in PKR">
          <ResponsiveContainer>
            <BarChart data={chart} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
              <Axes t={t} vertical x={{ type: 'number', tickFormatter: compact }} y={{ type: 'category', dataKey: 'label', width: 110 }} />
              <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={moneyTip} />} />
              <Bar dataKey="cost" name="Labour cost" fill={t.series[1]} radius={[0, 4, 4, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <TableWrap caption="Team cost" minW="min-w-[640px]">
        <thead className={theadCls}>
          <tr>
            <th scope="col" className={cn(th, 'text-left')}>Person</th>
            <th scope="col" className={cn(th, 'text-right')}>Hours</th>
            <th scope="col" className={cn(th, 'text-right')}>Billable</th>
            <th scope="col" className={cn(th, 'text-right')}>Cost</th>
            <th scope="col" className={cn(th, 'text-right')}>Revenue</th>
            <th scope="col" className={cn(th, 'w-36 text-left')}>Share of cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
          {members.map((m) => {
            const share = total > 0 ? (m.costPaisa / total) * 100 : 0;
            return (
              <tr key={m.employeeId} className={rowCls}>
                <td className="px-3 py-2"><span className="flex items-center gap-2 text-slate-800 dark:text-slate-100"><Avatar name={m.name} size="sm" />{m.name}</span></td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtHours(m.hours)}</td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{fmtHours(m.billableHours)}</td>
                <td className={cn(td, 'text-right text-slate-900 dark:text-white')}>{fmtMoneyFull(m.costPaisa)}</td>
                <td className={cn(td, 'text-right text-slate-700 dark:text-slate-200')}>{p.billingType === 'hourly' ? fmtMoneyFull(m.revenuePaisa, p.currency) : '—'}</td>
                <td className="px-3 py-2"><div className="flex items-center gap-2"><Meter value={share} status="neutral" label={`${m.name} share of cost`} /><span className="w-9 text-right tabular-nums text-slate-600 dark:text-slate-300">{fmtPct(share)}</span></div></td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      {p.billingType !== 'hourly' && (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Revenue is earned by the whole project here, not per person, so it is not split by team member.</p>
      )}
    </div>
  );
}

function MonthlyTab({ p }) {
  const t = useChartTheme();
  const pkr = isPkr(p);
  const rows = (p.monthly || []).map((m) => ({ month: m.month, label: monthLabel(m.month), hours: m.hours, revenue: m.revenuePaisa, cost: m.costPaisa, profit: m.revenuePaisa - m.costPaisa }));
  if (!rows.length) return <ChartEmpty>No approved hours on this project in this period, so there is no monthly split yet.</ChartEmpty>;
  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{pkr ? 'Revenue and labour cost by month' : 'Labour cost by month'}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {pkr ? (p.billingType === 'fixed' ? "Earned contract revenue is spread by each month's share of hours." : 'Each month as billed and as paid.') : `Revenue is in ${p.currency} and cost in PKR, so only cost is charted; revenue is in the table.`}
        </p>
        <div className="h-60" role="img" aria-label="Monthly revenue and labour cost">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
              <Axes t={t} x={{ dataKey: 'label' }} y={{ width: 52, tickFormatter: compact }} />
              <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip format={moneyTip} />} />
              {pkr && <Bar dataKey="revenue" name="Revenue" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />}
              <Bar dataKey="cost" name="Labour cost" fill={t.series[1]} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {pkr && <ChartLegend items={[{ label: 'Revenue', color: t.series[0] }, { label: 'Labour cost', color: t.series[1] }]} />}
      </section>
      <MonthTable rows={rows} currency={p.currency} comparable={pkr} />
    </div>
  );
}
