/**
 * @file departmentParts.jsx
 * @description Pieces for the Departments, Retention actions and Model pages (Agent B): a card-styled
 * chart tooltip, pulse skeleton blocks, the risk-level legend and the department × signal heat table.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { RISK, RISK_LEVELS, SIGNAL_KEYS, SIGNAL_LABELS, useRiskColor } from './attritionParts.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');

/** Recharts tooltip shell: title + rows of { label, value, color? } */
export function ChartTip({ active, title, rows }) {
  if (!active || !rows?.length) return null;
  return (
    <div className="min-w-[150px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
      {title && <p className="mb-1 font-semibold text-slate-900 dark:text-white">{title}</p>}
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} aria-hidden="true" />}
              {r.label}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Pulse blocks shaped like a page of tiles, then two cards */
export function PageSkeleton({ tiles = 4 }) {
  const block = 'animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]';
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: tiles }, (_, i) => <div key={i} className={cn(block, 'h-28')} />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className={cn(block, 'h-72')} />
        <div className={cn(block, 'h-72')} />
      </div>
      <div className={cn(block, 'h-64')} />
    </div>
  );
}

/** Legend for the four risk levels: swatch + icon + label (never colour alone) */
export function RiskLegend() {
  const color = useRiskColor();
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-4 text-xs text-slate-600 dark:text-slate-300">
      {RISK_LEVELS.map((l) => {
        const Icon = RISK[l].icon;
        return (
          <li key={l} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(l) }} aria-hidden="true" />
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {RISK[l].label}
          </li>
        );
      })}
    </ul>
  );
}

const deptHref = (d) => (d.departmentId ? `/attrition/employees?departmentId=${d.departmentId}` : null);
export const deptName = (d) => (d.departmentId ? d.departmentName : 'Unassigned');

/** Department × signal table. Cell = average points for that signal; darker green = more points. */
export function DepartmentHeatTable({ rows }) {
  const max = Math.max(1, ...rows.flatMap((r) => SIGNAL_KEYS.map((k) => r.signals?.[k] || 0)));
  const cell = (v) => {
    const a = v > 0 ? 0.08 + 0.72 * (v / max) : 0;
    return { style: { backgroundColor: `rgba(0,196,113,${a.toFixed(2)})` }, strong: a > 0.5 };
  };
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr className="text-left text-slate-500 dark:text-slate-400">
              <th scope="col" className="px-2 py-2 font-semibold">Department</th>
              {SIGNAL_KEYS.map((k) => (
                <th key={k} scope="col" className="px-2 py-2 text-center font-semibold">{SIGNAL_LABELS[k]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const href = deptHref(d);
              return (
                <tr key={d.departmentId || 'none'}>
                  <th scope="row" className="whitespace-nowrap px-2 py-2 text-left font-semibold text-slate-800 dark:text-slate-100">
                    {href ? (
                      <Link to={href} className="rounded hover:text-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:hover:text-[#00C471]">
                        {deptName(d)}
                      </Link>
                    ) : (
                      <span className="italic text-slate-500 dark:text-slate-400">{deptName(d)}</span>
                    )}
                    <span className="ml-1.5 font-normal text-slate-400">{d.totalEmployees}</span>
                  </th>
                  {SIGNAL_KEYS.map((k) => {
                    const v = d.signals?.[k] ?? 0;
                    const c = cell(v);
                    return (
                      <td key={k} style={c.style} className={cn('rounded px-2 py-2 text-center tabular-nums', c.strong ? 'font-semibold text-white' : 'text-slate-700 dark:text-slate-200')}>
                        {v ? v.toFixed(1) : '0'}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 px-2 pt-3 text-[11px] text-slate-500 dark:text-slate-400">
        <span>0 points</span>
        <span className="h-2 w-32 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(0,196,113,0.08), rgba(0,196,113,0.8))' }} aria-hidden="true" />
        <span>{max.toFixed(1)} points (highest here) · more points = more risk from that signal</span>
      </div>
    </>
  );
}
