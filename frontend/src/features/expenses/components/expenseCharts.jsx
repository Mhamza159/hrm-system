/**
 * @file expenseCharts.jsx
 * @description Expense report charts. Colors are the validated categorical slots used by payroll
 * reports and the loan ledger (aqua / blue / orange, stepped for dark mode). Every chart has a table
 * view; bars grow in with Recharts' animation unless the viewer prefers reduced motion.
 */

import React, { useState } from 'react';
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDownRight, ArrowUpRight, BarChart3, Minus, Table2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { motionTokens } from '../../../lib/motion.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { cardCls, compact, Progress } from '../../../components/common/kit.jsx';
import { pkr } from './expenseUi.jsx';

export const SERIES = {
  claimed: { label: 'Claimed', light: '#257de0', dark: '#338ced', dot: 'bg-[#257de0] dark:bg-[#338ced]' },
  approved: { label: 'Approved', light: '#00b894', dark: '#00a888', dot: 'bg-[#00b894] dark:bg-[#00a888]' },
  reimbursed: { label: 'Paid', light: '#f47230', dark: '#e76624', dot: 'bg-[#f47230] dark:bg-[#e76624]' }
};

export const monthShort = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short' });
};
export const monthLong = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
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

export function ViewToggle({ asTable, onChange }) {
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

/** Change against the previous period. `goodWhenUp` null = neutral (e.g. spending). */
export function Delta({ now, before, goodWhenUp = null, percent = true }) {
  if (before === null || before === undefined || (before === 0 && now === 0)) return <span className="text-xs text-slate-400">no earlier figure</span>;
  const diff = now - before;
  const pct = before ? Math.round((diff / Math.abs(before)) * 100) : null;
  const up = diff > 0;
  const Icon = diff === 0 ? Minus : up ? ArrowUpRight : ArrowDownRight;
  const tone = diff === 0 || goodWhenUp === null ? 'text-slate-500 dark:text-slate-400' : up === goodWhenUp ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400';
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums', tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {percent && pct !== null ? `${Math.abs(pct)}%` : diff === 0 ? 'same' : Math.abs(diff)}
      <span className="sr-only">{up ? 'up' : diff < 0 ? 'down' : ''} on the previous period</span>
    </span>
  );
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-[#1A3125] dark:bg-[#0A110D]">
      <p className="mb-1 font-semibold text-slate-900 dark:text-white">
        {monthLong(row.month)}, {row.claims} claim{row.claims === 1 ? '' : 's'}
      </p>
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

/** Claimed and approved as bars, paid as a line, one month per group. */
export function TrendChart({ trend }) {
  const [asTable, setAsTable] = useState(false);
  const dark = useIsDark();
  const reduce = useReducedMotion();
  const ink = dark ? '#94a3b8' : '#64748b';
  const anim = { isAnimationActive: !reduce, animationDuration: motionTokens.duration.slow * 1000 };
  const data = trend.map((t) => ({ ...t, label: monthShort(t.month) }));
  const has = trend.some((t) => t.claimed);
  const color = (k) => (dark ? SERIES[k].dark : SERIES[k].light);

  return (
    <Panel title="Spending by month" subtitle="What employees claimed, what was approved, and what has been paid." actions={<ViewToggle asTable={asTable} onChange={setAsTable} />}>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-1">
        {Object.entries(SERIES).map(([k, s]) => (
          <span key={k} className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className={cn('h-2.5 w-2.5', k === 'reimbursed' ? 'h-0.5 w-3 rounded-full' : 'rounded-sm', s.dot)} /> {s.label}
          </span>
        ))}
      </div>
      {!has ? (
        <p className="px-5 py-16 text-center text-sm text-slate-400">No claims in this period.</p>
      ) : asTable ? (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="mt-2 w-full text-xs">
            <caption className="sr-only">Spending by month</caption>
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                <th scope="col" className="py-2 text-left font-semibold">Month</th>
                <th scope="col" className="py-2 text-right font-semibold">Claims</th>
                {Object.entries(SERIES).map(([k, s]) => (
                  <th key={k} scope="col" className="py-2 text-right font-semibold">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {trend.map((t) => (
                <tr key={t.month} className="border-b border-slate-50 dark:border-[#1A3125]/60">
                  <td className="py-1.5">{monthLong(t.month)}</td>
                  <td className="py-1.5 text-right">{t.claims}</td>
                  <td className="py-1.5 text-right">{pkr(t.claimed)}</td>
                  <td className="py-1.5 text-right">{pkr(t.approved)}</td>
                  <td className="py-1.5 text-right">{pkr(t.reimbursed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-72 px-2 pb-3" role="img" aria-label="Chart of claimed, approved and paid amounts by month. Switch to Table for the figures.">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 0 }} barGap={3} barCategoryGap="24%" maxBarSize={24}>
              <CartesianGrid vertical={false} stroke={dark ? '#1A3125' : '#f1f5f9'} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: ink }} />
              <YAxis tickLine={false} axisLine={false} width={52} tick={{ fontSize: 11, fill: ink }} tickFormatter={compact} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: dark ? 'rgba(26,49,37,0.5)' : 'rgba(241,245,249,0.8)' }} />
              <Bar dataKey="claimed" name={SERIES.claimed.label} fill={color('claimed')} radius={[4, 4, 0, 0]} {...anim} />
              <Bar dataKey="approved" name={SERIES.approved.label} fill={color('approved')} radius={[4, 4, 0, 0]} {...anim} />
              <Line dataKey="reimbursed" name={SERIES.reimbursed.label} type="monotone" stroke={color('reimbursed')} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: dark ? '#111D17' : '#fff' }} activeDot={{ r: 5 }} {...anim} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** Part-to-whole in one bar (e.g. where claims stand), with a labelled legend. */
export function SegmentBar({ parts, total, label }) {
  const reduce = useReducedMotion();
  const sum = total ?? parts.reduce((s, p) => s + p.value, 0);
  if (!sum) return <p className="text-sm text-slate-400">Nothing yet.</p>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.display ?? p.value}`).join(', ')}`}>
        {parts
          .filter((p) => p.value > 0)
          .map((p, i) => (
            <motion.span
              key={p.key}
              className={cn('h-full origin-left', p.cls)}
              style={{ width: `${(p.value / sum) * 100}%` }}
              initial={{ scaleX: reduce ? 1 : 0 }}
              animate={{ scaleX: 1 }}
              transition={reduce ? { duration: 0 } : { duration: motionTokens.duration.slow, delay: i * 0.08, ease: motionTokens.easing.smooth }}
            />
          ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className={cn('h-2.5 w-2.5 rounded-sm', p.cls)} /> {p.label}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{p.display ?? p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Ranked horizontal bars with values; an optional marker where a limit sits. */
export function RankBars({ rows, empty, tone = 'blue' }) {
  if (!rows.length) return <p className="px-5 py-10 text-center text-sm text-slate-400">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3 px-5 pb-5 pt-1">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="min-w-0 truncate text-slate-700 dark:text-slate-200">
              {r.label}
              {r.sub && <span className="text-slate-400"> {r.sub}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(r.value)}</span>
          </div>
          <Progress value={(r.value / max) * 100} tone={r.tone || tone} label={r.label} />
        </li>
      ))}
    </ul>
  );
}
