/**
 * @file ledgerCharts.jsx
 * @description Company ledger charts. Colors are the validated categorical slots used by payroll
 * reports (aqua / blue / orange, stepped for dark mode); every chart has a table view and bars grow
 * in with Recharts' own animation unless the viewer prefers reduced motion.
 */

import React, { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { BarChart3, Table2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { motionTokens } from '../../../lib/motion.js';
import { cardCls, compact, pkr, monthName, Progress } from './loanParts.jsx';

export const SERIES = {
  disbursed: { label: 'Lent', light: '#257de0', dark: '#338ced', dot: 'bg-[#257de0] dark:bg-[#338ced]' },
  payroll: { label: 'Recovered through payroll', light: '#00b894', dark: '#00a888', dot: 'bg-[#00b894] dark:bg-[#00a888]' },
  direct: { label: 'Repaid directly', light: '#f47230', dark: '#e76624', dot: 'bg-[#f47230] dark:bg-[#e76624]' }
};

export function Panel({ title, subtitle, actions, children, className }) {
  return (
    <section className={cn(cardCls, 'flex flex-col', className)}>
      <header className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className="flex-1">{children}</div>
    </section>
  );
}

function ViewToggle({ asTable, onChange }) {
  return (
    <div className="flex rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Chart or table">
      {[
        [false, BarChart3, 'Chart'],
        [true, Table2, 'Table']
      ].map(([v, Icon, l]) => (
        <button
          key={l}
          type="button"
          aria-pressed={asTable === v}
          onClick={() => onChange(v)}
          className={cn('inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-semibold cursor-pointer', asTable === v ? 'bg-slate-100 text-slate-900 dark:bg-[#1A3125] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}
        >
          <Icon className="h-3.5 w-3.5" /> {l}
        </button>
      ))}
    </div>
  );
}

function Legend({ keys }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-1">
      {keys.map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <span className={cn('h-2.5 w-2.5 rounded-sm', SERIES[k].dot)} /> {SERIES[k].label}
        </span>
      ))}
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-[#1A3125] dark:bg-[#0A110D]">
      <p className="mb-1 font-semibold text-slate-900 dark:text-white">{payload[0].payload.full || label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center justify-between gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} /> {p.name}
          </span>
          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

function useChartTheme() {
  const dark = useIsDark();
  const reduce = useReducedMotion();
  return {
    dark,
    surface: dark ? '#111D17' : '#ffffff',
    ink: dark ? '#94a3b8' : '#64748b',
    grid: dark ? '#1A3125' : '#f1f5f9',
    cursor: dark ? 'rgba(26,49,37,0.5)' : 'rgba(241,245,249,0.8)',
    anim: { isAnimationActive: !reduce, animationDuration: motionTokens.duration.slow * 1000, animationEasing: 'ease-out' }
  };
}

/** Lent vs recovered per month: lending in one bar, recoveries stacked in the other. */
export function LendingChart({ trend }) {
  const [asTable, setAsTable] = useState(false);
  const t = useChartTheme();
  const data = trend.map((m) => ({ ...m, label: monthName(m.month).split(' ')[0], full: monthName(m.month, 'long') }));
  const has = trend.some((m) => m.disbursed || m.payroll || m.direct);
  const totals = trend.reduce((a, m) => ({ lent: a.lent + m.disbursed, rec: a.rec + m.payroll + m.direct }), { lent: 0, rec: 0 });

  return (
    <Panel
      title="Lending and recovery"
      subtitle={`Last ${trend.length} months: ${pkr(totals.lent)} lent, ${pkr(totals.rec)} recovered.`}
      actions={<ViewToggle asTable={asTable} onChange={setAsTable} />}
    >
      <Legend keys={['disbursed', 'payroll', 'direct']} />
      {!has ? (
        <p className="px-5 py-16 text-center text-sm text-slate-400">No money was lent or recovered in this period.</p>
      ) : asTable ? (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="mt-2 w-full text-xs">
            <caption className="sr-only">Lending and recovery by month</caption>
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                <th scope="col" className="py-2 text-left font-semibold">Month</th>
                {['disbursed', 'payroll', 'direct'].map((k) => (
                  <th key={k} scope="col" className="py-2 text-right font-semibold">
                    {SERIES[k].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {data.map((m) => (
                <tr key={m.month} className="border-b border-slate-50 dark:border-[#1A3125]/60">
                  <td className="py-1.5">{m.full}</td>
                  <td className="py-1.5 text-right">{pkr(m.disbursed)}</td>
                  <td className="py-1.5 text-right">{pkr(m.payroll)}</td>
                  <td className="py-1.5 text-right">{pkr(m.direct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-72 px-2 pb-3" role="img" aria-label="Bar chart of money lent and recovered each month. Switch to Table for the figures.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 0 }} barGap={3} barCategoryGap="22%" maxBarSize={22}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: t.ink }} />
              <YAxis tickLine={false} axisLine={false} width={52} tick={{ fontSize: 11, fill: t.ink }} tickFormatter={compact} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: t.cursor }} />
              <Bar dataKey="disbursed" name={SERIES.disbursed.label} fill={t.dark ? SERIES.disbursed.dark : SERIES.disbursed.light} radius={[4, 4, 0, 0]} {...t.anim} />
              <Bar dataKey="payroll" name={SERIES.payroll.label} stackId="rec" fill={t.dark ? SERIES.payroll.dark : SERIES.payroll.light} stroke={t.surface} strokeWidth={2} {...t.anim} />
              <Bar dataKey="direct" name={SERIES.direct.label} stackId="rec" fill={t.dark ? SERIES.direct.dark : SERIES.direct.light} stroke={t.surface} strokeWidth={2} radius={[4, 4, 0, 0]} {...t.anim} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** What payroll will recover in each of the next six open months. */
export function ForecastChart({ upcoming }) {
  const t = useChartTheme();
  const data = upcoming.map((m) => ({ ...m, label: monthName(m.month).split(' ')[0], full: `${monthName(m.month, 'long')}, ${m.accounts} account${m.accounts === 1 ? '' : 's'}` }));
  const total = upcoming.reduce((s, m) => s + m.amount, 0);
  return (
    <Panel title="Expected recoveries" subtitle={`Next six payrolls: ${pkr(total)} from scheduled installments.`}>
      {total === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-slate-400">No installments are scheduled.</p>
      ) : (
        <>
          <div className="h-44 px-2" role="img" aria-label={`Column chart of expected recoveries: ${data.map((d) => `${d.full} ${pkr(d.amount)}`).join('; ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} maxBarSize={30}>
                <CartesianGrid vertical={false} stroke={t.grid} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: t.ink }} />
                <YAxis hide />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: t.cursor }} />
                <Bar dataKey="amount" name="Expected" fill={t.dark ? SERIES.payroll.dark : SERIES.payroll.light} radius={[4, 4, 0, 0]} {...t.anim} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="px-5 pb-4 text-xs text-slate-500 dark:text-slate-400">
            {monthName(upcoming[0].month, 'long')}: <b className="tabular-nums text-slate-900 dark:text-white">{pkr(upcoming[0].amount)}</b> from {upcoming[0].accounts} account{upcoming[0].accounts === 1 ? '' : 's'}, including anything overdue.
          </p>
        </>
      )}
    </Panel>
  );
}

/** Horizontal share bars: one hue, labelled values, no chart needed. */
export function ShareBars({ rows, empty }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  if (!rows.length) return <p className="px-5 py-10 text-center text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-3 px-5 pb-5 pt-1">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="truncate text-slate-700 dark:text-slate-200">
              {r.label}
              {r.sub && <span className="text-slate-400"> {r.sub}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
              {pkr(r.value)} <span className="font-normal text-slate-400">{Math.round((r.value / total) * 100)}%</span>
            </span>
          </div>
          <Progress value={(r.value / max) * 100} tone={r.tone || 'blue'} label={r.label} />
        </li>
      ))}
    </ul>
  );
}
