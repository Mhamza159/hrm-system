/**
 * @file assetCharts.jsx
 * @description Register charts. Colors are the validated categorical slots used across the finance
 * reports (aqua / blue / orange, stepped for dark mode); every chart has a table view and grows in
 * with Recharts' animation unless the viewer prefers reduced motion.
 */

import React, { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { BarChart3, Table2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { motionTokens } from '../../../lib/motion.js';
import { useIsDark } from '../../payroll/reports/reportParts.jsx';
import { cardCls, compact, Progress } from '../../../components/common/kit.jsx';
import { TYPES, pkr } from './assetParts.jsx';

const C = {
  store: { label: 'In store', light: '#00b894', dark: '#00a888', dot: 'bg-[#00b894] dark:bg-[#00a888]' },
  held: { label: 'With employees', light: '#257de0', dark: '#338ced', dot: 'bg-[#257de0] dark:bg-[#338ced]' },
  other: { label: 'In repair or out of service', light: '#f47230', dark: '#e76624', dot: 'bg-[#f47230] dark:bg-[#e76624]' }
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

function Toggle({ asTable, onChange }) {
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

function useTheme() {
  const dark = useIsDark();
  const reduce = useReducedMotion();
  return {
    dark,
    ink: dark ? '#94a3b8' : '#64748b',
    grid: dark ? '#1A3125' : '#f1f5f9',
    cursor: dark ? 'rgba(26,49,37,0.5)' : 'rgba(241,245,249,0.8)',
    surface: dark ? '#111D17' : '#ffffff',
    anim: { isAnimationActive: !reduce, animationDuration: motionTokens.duration.slow * 1000 },
    fill: (k) => (dark ? C[k].dark : C[k].light)
  };
}

function Tip({ active, payload, money }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-[#1A3125] dark:bg-[#0A110D]">
      <p className="mb-1 font-semibold text-slate-900 dark:text-white">{row.full || row.label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center justify-between gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} /> {p.name}
          </span>
          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{money ? pkr(p.value) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

/** How many of each type there are, split by where they are. */
export function TypeChart({ byType }) {
  const [asTable, setAsTable] = useState(false);
  const t = useTheme();
  const data = byType.map((x) => ({ ...x, label: TYPES[x.type]?.label || x.type, store: x.count - x.assigned - (x.other || 0), held: x.assigned }));
  return (
    <Panel title="What the company owns" subtitle="By type, and whether it is with someone or in the store." actions={<Toggle asTable={asTable} onChange={setAsTable} />}>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-1">
        {['held', 'store'].map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className={cn('h-2.5 w-2.5 rounded-sm', C[k].dot)} /> {C[k].label}
          </span>
        ))}
      </div>
      {!data.length ? (
        <p className="px-5 py-14 text-center text-sm text-slate-400">Nothing registered yet.</p>
      ) : asTable ? (
        <div className="overflow-x-auto px-5 pb-4">
          <table className="mt-2 w-full text-xs">
            <caption className="sr-only">Assets by type</caption>
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                {['Type', 'Total', 'With employees', 'Other', 'Cost', 'Worth today'].map((h, i) => (
                  <th key={h} scope="col" className={cn('py-2 font-semibold', i ? 'text-right' : 'text-left')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {data.map((x) => (
                <tr key={x.type} className="border-b border-slate-50 dark:border-[#1A3125]/60">
                  <td className="py-1.5">{x.label}</td>
                  <td className="py-1.5 text-right">{x.count}</td>
                  <td className="py-1.5 text-right">{x.assigned}</td>
                  <td className="py-1.5 text-right">{x.count - x.assigned}</td>
                  <td className="py-1.5 text-right">{pkr(x.cost)}</td>
                  <td className="py-1.5 text-right">{pkr(x.bookValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-2 pb-3" style={{ height: Math.max(180, data.length * 38 + 30) }} role="img" aria-label="Bar chart of assets by type, split between employees and the store. Switch to Table for the figures.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid horizontal={false} stroke={t.grid} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: t.ink }} />
              <YAxis type="category" dataKey="label" width={110} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: t.ink }} />
              <Tooltip content={<Tip />} cursor={{ fill: t.cursor }} />
              <Bar dataKey="held" name={C.held.label} stackId="a" fill={t.fill('held')} stroke={t.surface} strokeWidth={2} {...t.anim} />
              <Bar dataKey="store" name="In store or elsewhere" stackId="a" fill={t.fill('store')} stroke={t.surface} strokeWidth={2} radius={[0, 4, 4, 0]} {...t.anim} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** Money spent on repairs, month by month. */
export function RepairSpendChart({ months }) {
  const t = useTheme();
  const data = months.map((m) => {
    const [y, mo] = m.month.split('-').map(Number);
    const d = new Date(y, mo - 1, 1);
    return { ...m, label: d.toLocaleDateString('en-GB', { month: 'short' }), full: `${d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}, ${m.repairs} repair${m.repairs === 1 ? '' : 's'}` };
  });
  const total = months.reduce((s, m) => s + m.cost, 0);
  return (
    <Panel title="Repair spend" subtitle={`Last 12 months: ${pkr(total)} across ${months.reduce((s, m) => s + m.repairs, 0)} repairs.`}>
      {total === 0 && !months.some((m) => m.repairs) ? (
        <p className="px-5 py-12 text-center text-sm text-slate-400">No repairs in the last 12 months.</p>
      ) : (
        <div className="h-44 px-2 pb-3" role="img" aria-label={`Column chart of repair spend by month: ${data.map((d) => `${d.full} ${pkr(d.cost)}`).join('; ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} maxBarSize={22}>
              <CartesianGrid vertical={false} stroke={t.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: t.ink }} />
              <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: t.ink }} tickFormatter={compact} />
              <Tooltip content={<Tip money />} cursor={{ fill: t.cursor }} />
              <Bar dataKey="cost" name="Spent" fill={t.fill('other')} radius={[4, 4, 0, 0]} {...t.anim} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** Small ranked bars with counts. */
export function CountBars({ rows, empty, tone = 'blue' }) {
  if (!rows.length) return <p className="px-5 py-8 text-center text-sm text-slate-400">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3 px-5 pb-5 pt-1">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex justify-between gap-3 text-xs">
            <span className="truncate text-slate-700 dark:text-slate-200">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
              {r.value}
              {r.sub && <span className="font-normal text-slate-400"> {r.sub}</span>}
            </span>
          </div>
          <Progress value={(r.value / max) * 100} tone={tone} label={r.label} />
        </li>
      ))}
    </ul>
  );
}
