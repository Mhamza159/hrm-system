/**
 * @file templateKit.jsx
 * @description Small shared pieces for the KPI template screens: weight maths and validation that
 * mirror the backend schema, the stacked weight bar, and the cards/table switch.
 */

import React from 'react';
import { LayoutGrid, Table2 } from 'lucide-react';
import { foldOther, useChartTheme } from '../../projects/components/reportKit.jsx';

/** Same limits as performance.validation.js (kpiItemSchema / createKpiTemplateSchema) */
export const LIMITS = { nameMin: 3, nameMax: 120, descMax: 1000, titleMin: 3, titleMax: 150, criteriaMin: 3, criteriaMax: 500 };

export const sumWeights = (kpis = []) => kpis.reduce((s, k) => s + (Number(k.weightage) || 0), 0);

/** State of the weight total, with the words to show next to it */
export function weightState(total) {
  if (total === 100) return { status: 'good', text: 'All 100% assigned' };
  if (total < 100) return { status: 'warning', text: `${100 - total}% left to assign` };
  return { status: 'critical', text: `${total - 100}% over` };
}

/** Integer weights that add up to exactly 100 (the first rows take the remainder) */
export function splitEvenly(n) {
  if (n <= 0) return [];
  const base = Math.floor(100 / n);
  const extra = 100 - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Client copy of the backend rules. Returns per-field messages and an ordered list of problems.
 * @param form { name, designationId, description, kpis: [{ title, description, weightage, targetCriteria }] }
 */
export function validateTemplate(form) {
  const errors = { kpis: [] };
  const issues = [];
  const add = (msg) => {
    issues.push(msg);
    return msg;
  };
  const name = form.name.trim();
  if (name.length < LIMITS.nameMin) errors.name = add(`Template name needs at least ${LIMITS.nameMin} characters`);
  else if (name.length > LIMITS.nameMax) errors.name = add(`Template name can be at most ${LIMITS.nameMax} characters`);
  if (!form.designationId) errors.designationId = add('Pick the designation this template is for');
  if (form.description.trim().length > LIMITS.descMax) errors.description = add(`Description can be at most ${LIMITS.descMax} characters`);
  if (!form.kpis.length) add('Add at least one KPI');
  form.kpis.forEach((k, i) => {
    const e = {};
    const n = i + 1;
    const title = k.title.trim();
    const crit = k.targetCriteria.trim();
    const w = Number(k.weightage);
    if (title.length < LIMITS.titleMin) e.title = add(`KPI ${n}: title needs at least ${LIMITS.titleMin} characters`);
    else if (title.length > LIMITS.titleMax) e.title = add(`KPI ${n}: title can be at most ${LIMITS.titleMax} characters`);
    if (crit.length < LIMITS.criteriaMin) e.targetCriteria = add(`KPI ${n}: target criteria needs at least ${LIMITS.criteriaMin} characters`);
    else if (crit.length > LIMITS.criteriaMax) e.targetCriteria = add(`KPI ${n}: target criteria can be at most ${LIMITS.criteriaMax} characters`);
    if (k.description.trim().length > LIMITS.descMax) e.description = add(`KPI ${n}: description can be at most ${LIMITS.descMax} characters`);
    if (k.weightage === '' || !Number.isInteger(w) || w < 1 || w > 100) e.weightage = add(`KPI ${n}: weight must be a whole number from 1 to 100`);
    errors.kpis[i] = e;
  });
  const total = sumWeights(form.kpis);
  if (form.kpis.length && total !== 100) errors.total = add(`Weights add up to ${total}%; they must total exactly 100%`);
  return { errors, issues, valid: issues.length === 0, total };
}

/** Donut / bar slices: one per KPI, folded to at most 6 */
export const weightSlices = (kpis = []) =>
  foldOther(
    kpis.map((k, i) => ({ name: `${i + 1}. ${k.title || 'Untitled KPI'}`, value: Number(k.weightage) || 0 })),
    'value',
    6,
    'Other KPIs'
  );

/** Thin stacked bar: each KPI's share of the 100%, with a legend under it */
export function WeightBar({ kpis = [], legend = 3 }) {
  const t = useChartTheme();
  const slices = weightSlices(kpis);
  const total = slices.reduce((s, r) => s + r.value, 0);
  const fill = (r, i) => (r.isOther ? (t.dark ? '#475569' : '#cbd5e1') : t.series[i]);
  if (!total) return <p className="text-xs text-slate-500 dark:text-slate-400">No KPIs yet</p>;
  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="img" aria-label={slices.map((r) => `${r.name} ${r.value}%`).join(', ')}>
        {slices.map((r, i) => (
          <span key={r.name} title={`${r.name}: ${r.value}%`} className="h-full border-r border-white last:border-r-0 dark:border-[#111D17]" style={{ width: `${(r.value / Math.max(total, 100)) * 100}%`, background: fill(r, i) }} />
        ))}
      </div>
      {legend > 0 && (
        <ul className="space-y-1">
          {slices.slice(0, legend).map((r, i) => (
            <li key={r.name} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: fill(r, i) }} aria-hidden="true" />
                <span className="truncate">{r.name}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">{r.value}%</span>
            </li>
          ))}
          {slices.length > legend && <li className="text-[11px] text-slate-500 dark:text-slate-400">and {kpis.length - legend} more</li>}
        </ul>
      )}
    </div>
  );
}

/** Cards / table switch for the template list */
export function LayoutToggle({ value, onChange }) {
  return (
    <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5 dark:border-[#1A3125]" role="group" aria-label="Layout">
      {[
        ['cards', LayoutGrid, 'Cards'],
        ['table', Table2, 'Table']
      ].map(([v, Icon, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 ${value === v ? 'bg-slate-100 text-slate-900 dark:bg-[#1A3125] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {l}
        </button>
      ))}
    </div>
  );
}

/** Coverage state for one coverage row and (optionally) one template */
export function coverageText(row, template) {
  if (!row) return { status: 'neutral', text: 'Designation not found in the active list' };
  if (!row.template) return { status: 'critical', text: 'No active template' };
  if (template && row.template._id !== template._id) return { status: 'warning', text: `"${row.template.name}" is used instead` };
  return { status: 'good', text: 'Used at next launch' };
}

