/**
 * @file SalaryFields.jsx
 * @description Shared salary inputs for the assign and revise modals: the five monthly components
 * (entered in PKR, sent as integer paisa) with a live gross, and the statutory deduction switches.
 */

import React from 'react';
import { cn } from '../../../lib/utils.js';

export const SALARY_PARTS = [
  { key: 'basicSalary', label: 'Basic salary', required: true },
  { key: 'houseRentAllowance', label: 'House rent' },
  { key: 'medicalAllowance', label: 'Medical' },
  { key: 'conveyanceAllowance', label: 'Conveyance' },
  { key: 'otherAllowances', label: 'Other allowances' }
];

export const fieldCls =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-colors';

export const pkr = (v) => parseFloat(v) || 0;
export const grossOf = (form) => SALARY_PARTS.reduce((sum, p) => sum + pkr(form[p.key]), 0);
export const toPaisa = (v) => Math.round(pkr(v) * 100);

/** Body fields for the API (integer paisa + statutory flags). */
export const salaryPayload = (form) => ({
  ...Object.fromEntries(SALARY_PARTS.map((p) => [p.key, toPaisa(form[p.key])])),
  eobiEnabled: Boolean(form.eobiEnabled),
  pessiEnabled: Boolean(form.pessiEnabled),
  providentFundEnabled: Boolean(form.providentFundEnabled),
  providentFundRate: form.providentFundEnabled ? pkr(form.providentFundRate) : 0
});

export function SalaryComponents({ form, set }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {SALARY_PARTS.map((p) => (
        <label key={p.key} className={cn('block', p.key === 'basicSalary' && 'sm:col-span-2')}>
          <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            {p.label} {p.required && <span className="text-rose-500">*</span>}
          </span>
          <span className="relative block">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">PKR</span>
            <input
              id={`sal-${p.key}`}
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              required={p.required}
              value={form[p.key]}
              onChange={(e) => set({ [p.key]: e.target.value })}
              placeholder="0"
              className={cn(fieldCls, 'pl-12 tabular-nums')}
            />
          </span>
        </label>
      ))}
    </div>
  );
}

function Toggle({ id, checked, onChange, title, hint }) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
      <span>
        <span className="block text-xs font-semibold text-slate-900 dark:text-white">{title}</span>
        <span className="block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>
      </span>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 rounded border-slate-300 accent-[#00C471] cursor-pointer" />
    </label>
  );
}

export function StatutoryFields({ form, set }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 divide-y divide-slate-100 dark:divide-slate-800">
      <Toggle id="sal-eobi" checked={form.eobiEnabled} onChange={(v) => set({ eobiEnabled: v })} title="EOBI" hint="Old-age benefit contribution (employee + employer)" />
      <Toggle id="sal-pessi" checked={form.pessiEnabled} onChange={(v) => set({ pessiEnabled: v })} title="PESSI" hint="Punjab social security (employer contribution)" />
      <Toggle id="sal-pf" checked={form.providentFundEnabled} onChange={(v) => set({ providentFundEnabled: v })} title="Provident fund" hint="A share of basic salary saved every month" />
      {form.providentFundEnabled && (
        <label className="flex items-center gap-2 py-2.5 text-xs text-slate-600 dark:text-slate-300">
          Employee contribution
          <input
            id="sal-pf-rate"
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={form.providentFundRate}
            onChange={(e) => set({ providentFundRate: e.target.value })}
            className="w-20 h-8 px-2 text-center text-sm font-semibold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
          % of basic
        </label>
      )}
    </div>
  );
}

/** Live gross with the basic share, the figure payroll will start from. */
export function GrossPreview({ form, previousGross = null }) {
  const gross = grossOf(form);
  const basic = pkr(form.basicSalary);
  const share = gross ? Math.round((basic / gross) * 100) : 0;
  const diff = previousGross != null ? gross - previousGross : null;
  return (
    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">Gross per month</p>
        <p className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">PKR {Math.round(gross).toLocaleString('en-PK')}</p>
      </div>
      <div className="text-right text-[11px] text-slate-600 dark:text-slate-300">
        <p>Basic is {share}% of gross</p>
        {diff != null && previousGross > 0 && (
          <p className={cn('font-semibold tabular-nums', diff > 0 ? 'text-emerald-700 dark:text-emerald-300' : diff < 0 ? 'text-rose-600' : 'text-slate-500')}>
            {diff > 0 ? '+' : ''}
            PKR {Math.round(diff).toLocaleString('en-PK')} ({diff > 0 ? '+' : ''}
            {((diff / previousGross) * 100).toFixed(1)}%) vs now
          </p>
        )}
      </div>
    </div>
  );
}
