/**
 * @file reportParts.jsx
 * @description Building blocks of the payroll reports: period presets, pay-type names, CSV export,
 * the KPI strip with change against the previous period, share bars, and the monthly cost chart.
 * Chart colors are the validated categorical slots 1-3 (aqua/blue/orange), stepped for dark mode.
 */

import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowUpRight, ArrowDownRight, Minus, Download, Table2, BarChart3 } from 'lucide-react';
import { MONTHS } from '../components/PayrollParts.jsx';
import { cn } from '../../../lib/utils.js';

export const SHORT = MONTHS.map((m) => m.slice(0, 3));
export const ym = (p) => `${p.year}-${String(p.month).padStart(2, '0')}`;
export const monthLabel = (p) => `${MONTHS[p.month - 1]} ${p.year}`;
export const rangeLabel = (from, to) =>
  ym(from) === ym(to) ? monthLabel(from) : from.year === to.year ? `${SHORT[from.month - 1]} – ${SHORT[to.month - 1]} ${to.year}` : `${SHORT[from.month - 1]} ${from.year} – ${SHORT[to.month - 1]} ${to.year}`;

/** Presets HR actually asks for; the Pakistani tax year runs July to June. */
export function periodPresets(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const taxYearEnd = m >= 7 ? y + 1 : y; // tax year is named after the June it ends in
  const back = (n) => {
    const i = y * 12 + (m - 1) - n;
    return { year: Math.floor(i / 12), month: (i % 12) + 1 };
  };
  return [
    { id: 'ytd', label: `This year (${y})`, from: { year: y, month: 1 }, to: { year: y, month: m } },
    { id: 'tax', label: `Tax year ${taxYearEnd} (Jul ${taxYearEnd - 1} – Jun ${taxYearEnd})`, from: { year: taxYearEnd - 1, month: 7 }, to: { year: taxYearEnd, month: 6 } },
    { id: 'last12', label: 'Last 12 months', from: back(11), to: { year: y, month: m } },
    { id: 'lastYear', label: `Last year (${y - 1})`, from: { year: y - 1, month: 1 }, to: { year: y - 1, month: 12 } },
    { id: 'lastTax', label: `Tax year ${taxYearEnd - 1}`, from: { year: taxYearEnd - 2, month: 7 }, to: { year: taxYearEnd - 1, month: 6 } },
    { id: 'thisMonth', label: 'This month', from: { year: y, month: m }, to: { year: y, month: m } }
  ];
}

export const EARNING_LABELS = {
  basic: 'Basic salary',
  house_rent: 'House rent',
  medical: 'Medical',
  conveyance: 'Conveyance',
  allowance: 'Other allowances',
  overtime: 'Overtime',
  bonus: 'Bonus',
  arrears: 'Arrears',
  encashment: 'Leave encashment',
  reimbursement: 'Expense reimbursements',
  loan_disbursement: 'Loans paid through payroll'
};
export const DEDUCTION_LABELS = {
  tax: 'Income tax',
  eobi: 'EOBI (employee)',
  pessi: 'Social security',
  provident_fund: 'Provident fund (employee)',
  unpaid_leave: 'Unpaid leave',
  late_penalty: 'Late arrivals',
  loan_installment: 'Loan installments',
  advance: 'Salary advances',
  manual: 'Other deductions'
};

/** Integer paisa → "1,234,567" (no currency, for dense tables and CSV). */
export const amt = (paisa) => Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK');
export const pkr = (paisa) => `PKR ${amt(paisa)}`;
export const compact = (paisa) => {
  const v = (Number(paisa) || 0) / 100;
  if (Math.abs(v) >= 10_000_000) return `${(v / 10_000_000).toFixed(2)} Cr`;
  if (Math.abs(v) >= 100_000) return `${(v / 100_000).toFixed(1)} Lac`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1000)}K`;
  return String(Math.round(v));
};

/** CSV that Excel opens as UTF-8; amounts are exported in rupees. */
export function downloadCsv(filename, columns, rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  rows.forEach((r) => lines.push(columns.map((c) => esc(c.money ? Math.round((Number(c.get(r)) || 0)) / 100 : c.get(r))).join(',')));
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ExportButton({ onClick, disabled, label = 'Export CSV' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer print:hidden"
    >
      <Download className="w-3.5 h-3.5" /> {label}
    </button>
  );
}

/** Change against the previous period; `goodWhenUp` (true/false/null) decides the colour. */
export function Delta({ now, before, goodWhenUp = true }) {
  if (!before) return <span className="text-[11px] text-slate-400">No earlier data</span>;
  const pct = ((now - before) / before) * 100;
  const flat = Math.abs(pct) < 0.5;
  const up = pct > 0;
  // goodWhenUp null: a cost moving is neither good nor bad, so it stays neutral
  const good = flat || goodWhenUp === null ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums',
        good === null ? 'text-slate-500' : good ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
      )}
    >
      <Icon className="w-3 h-3" aria-hidden="true" />
      {flat ? 'No change' : `${Math.abs(pct).toFixed(1)}%`}
      <span className="sr-only"> {up ? 'up' : 'down'} on the previous period</span>
    </span>
  );
}

export function Panel({ title, subtitle, actions, children, className }) {
  return (
    <section className={cn('rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 break-inside-avoid', className)}>
      {(title || actions) && (
        <header className="px-4 pt-4 pb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Horizontal share bars: a label, its amount and its share of the total. */
export function ShareBars({ items, total, tone = 'bg-[#00b894] dark:bg-[#00a888]', empty = 'Nothing in this period.' }) {
  if (!items.length) return <p className="px-4 pb-4 text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="px-4 pb-4 space-y-2.5">
      {items.map((it) => {
        const share = total ? (it.value / total) * 100 : 0;
        return (
          <li key={it.key}>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="text-slate-700 dark:text-slate-200 truncate">{it.label}</span>
              <span className="tabular-nums text-slate-900 dark:text-white font-semibold whitespace-nowrap">
                {pkr(it.value)} <span className="text-slate-400 font-normal">{share.toFixed(1)}%</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.max(share, 0.5)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SERIES = [
  { key: 'net', label: 'Net pay to employees', light: '#00b894', dark: '#00a888', dot: 'bg-[#00b894] dark:bg-[#00a888]' },
  { key: 'deductions', label: 'Withheld from pay', light: '#257de0', dark: '#338ced', dot: 'bg-[#257de0] dark:bg-[#338ced]' },
  { key: 'employerContributions', label: 'Employer contributions', light: '#f47230', dark: '#e76624', dot: 'bg-[#f47230] dark:bg-[#e76624]' }
];

/** SVG fills cannot follow Tailwind's dark: variant, so the chart reads the theme class itself. */
export function useIsDark() {
  const read = () => document.documentElement.classList.contains('dark');
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(read()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

function CostTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const m = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md text-xs min-w-[13rem]">
      <p className="font-bold text-slate-900 dark:text-white mb-1">{monthLabel(m)}</p>
      {SERIES.map((s) => (
        <p key={s.key} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className={cn('w-2 h-2 rounded-sm', s.dot)} />
            {s.label}
          </span>
          <span className="tabular-nums text-slate-900 dark:text-white">{amt(m[s.key])}</span>
        </p>
      ))}
      <p className="flex justify-between gap-4 pt-1 mt-1 border-t border-slate-100 dark:border-slate-800 font-semibold text-slate-900 dark:text-white">
        <span>Cost to company</span>
        <span className="tabular-nums">{amt(m.employerCost)}</span>
      </p>
      <p className="text-slate-400 mt-0.5">{m.employees} employees</p>
    </div>
  );
}

/** Monthly cost to company, split into what employees got, what was withheld, and what the company added on top. */
export function MonthlyCostChart({ monthly }) {
  const [asTable, setAsTable] = useState(false);
  const dark = useIsDark();
  const surface = dark ? '#0f172a' : '#ffffff';
  const ink = dark ? '#94a3b8' : '#64748b';
  const data = monthly.map((m) => ({ ...m, label: `${SHORT[m.month - 1]}${monthly.length > 12 || monthly[0].year !== monthly[monthly.length - 1].year ? ` ${String(m.year).slice(2)}` : ''}` }));
  const hasData = monthly.some((m) => m.employerCost > 0);

  return (
    <Panel
      title="Monthly cost to company"
      subtitle="Each bar is gross pay plus the company’s own contributions, split by where the money went."
      actions={
        <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 print:hidden" role="group" aria-label="Chart or table">
          {[
            [false, BarChart3, 'Chart'],
            [true, Table2, 'Table']
          ].map(([v, Icon, l]) => (
            <button
              key={l}
              type="button"
              aria-pressed={asTable === v}
              onClick={() => setAsTable(v)}
              className={cn(
                'h-7 px-2.5 inline-flex items-center gap-1 rounded-md text-xs font-semibold cursor-pointer',
                asTable === v ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              )}
            >
              <Icon className="w-3.5 h-3.5" /> {l}
            </button>
          ))}
        </div>
      }
    >
      <div className="px-4 pb-1 flex flex-wrap gap-x-4 gap-y-1">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className={cn('w-2.5 h-2.5 rounded-sm', s.dot)} /> {s.label}
          </span>
        ))}
      </div>
      {!hasData ? (
        <p className="px-4 py-12 text-center text-sm text-slate-400">No payroll was released in this period.</p>
      ) : asTable ? (
        <div className="overflow-x-auto px-4 pb-4">
          <table className="w-full text-xs mt-2">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr className="border-b border-slate-100 dark:border-slate-800">
                <th scope="col" className="py-2 text-left font-semibold">Month</th>
                <th scope="col" className="py-2 text-right font-semibold">Employees</th>
                {SERIES.map((s) => (
                  <th key={s.key} scope="col" className="py-2 text-right font-semibold">{s.label}</th>
                ))}
                <th scope="col" className="py-2 text-right font-semibold">Cost to company</th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-slate-700 dark:text-slate-200">
              {monthly.map((m) => (
                <tr key={ym(m)} className="border-b border-slate-50 dark:border-slate-800/60">
                  <td className="py-1.5">{monthLabel(m)}</td>
                  <td className="py-1.5 text-right">{m.employees}</td>
                  {SERIES.map((s) => (
                    <td key={s.key} className="py-1.5 text-right">{amt(m[s.key])}</td>
                  ))}
                  <td className="py-1.5 text-right font-semibold">{amt(m.employerCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-72 px-2 pb-3" role="img" aria-label="Stacked bar chart of monthly cost to company. Switch to Table for the figures.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 12, right: 12, left: 4, bottom: 0 }} barCategoryGap="28%" maxBarSize={44}>
              <CartesianGrid vertical={false} stroke={dark ? '#1e293b' : '#f1f5f9'} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: ink }} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fontSize: 11, fill: ink }} tickFormatter={compact} />
              <Tooltip content={<CostTooltip />} cursor={{ fill: dark ? 'rgba(30,41,59,0.5)' : 'rgba(241,245,249,0.7)' }} />
              {SERIES.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  stackId="cost"
                  fill={dark ? s.dark : s.light}
                  stroke={surface}
                  strokeWidth={2}
                  radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : 0}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

/** A dense report table: sticky header, right-aligned money, a totals row. */
export function ReportTable({ columns, rows, totals, rowKey, empty = 'No data for this period.', caption }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('py-2.5 px-3 font-semibold whitespace-nowrap', c.money || c.num ? 'text-right' : 'text-left', c.className)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="py-10 text-center text-sm text-slate-400">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn(
                    'py-2 px-3 whitespace-nowrap',
                    c.money || c.num ? 'text-right tabular-nums text-slate-700 dark:text-slate-200' : 'text-slate-700 dark:text-slate-200',
                    c.className
                  )}
                >
                  {c.render ? c.render(r) : c.money ? amt(c.get(r)) : c.get(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totals && rows.length > 0 && (
          <tfoot>
            <tr className="border-t-2 border-double border-slate-300 dark:border-slate-600 font-bold text-slate-900 dark:text-white bg-slate-50/60 dark:bg-slate-950/40">
              {columns.map((c, i) => (
                <td key={c.key} className={cn('py-2.5 px-3 whitespace-nowrap', c.money || c.num ? 'text-right tabular-nums' : 'text-left', c.className)}>
                  {i === 0 ? 'Total' : c.money ? amt(c.get(totals)) : c.num && c.get(totals) !== undefined ? c.get(totals) : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
