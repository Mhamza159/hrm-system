/**
 * @file PayslipDocument.jsx
 * @description The salary slip itself, rendered from the server's slip view (GET /payslips/:id or
 * the sample template). It is a paper document, so it stays white in dark mode and prints as-is.
 */

import React from 'react';
import { cn } from '../../../lib/utils.js';

const amt = (paisa) => ((Number(paisa) || 0) / 100).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const METHOD = { bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque' };
const STATUS = {
  draft: { label: 'Draft', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  approved: { label: 'Approved', cls: 'bg-violet-50 text-violet-700 ring-violet-200' },
  paid: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' }
};

function Field({ label, value }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 py-1 text-[13px]">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-slate-900 break-words">{value || '—'}</dd>
    </div>
  );
}

function Ledger({ title, items, totalLabel, total, tone }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between border-b border-slate-200 pb-1.5">
        <h3 className={cn('text-[13px] font-bold', tone)}>{title}</h3>
        <span className="text-[11px] text-slate-400">PKR</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {items.length === 0 && <li className="py-2 text-[13px] text-slate-400">None</li>}
        {items.map((it, i) => (
          <li key={`${it.name}-${i}`} className="flex items-start justify-between gap-3 py-2 text-[13px]">
            <span className="text-slate-700">
              {it.name}
              {it.description && <span className="block text-[11px] text-slate-400">{it.description}</span>}
            </span>
            <span className="tabular-nums font-medium text-slate-900">{amt(it.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t-2 border-slate-200 pt-2 text-[13px] font-bold text-slate-900">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{amt(total)}</span>
      </div>
    </div>
  );
}

export function PayslipDocument({ view, className }) {
  if (!view) return null;
  const { company, employee, payment, attendance, period, ytd, employerContributions: ec } = view;
  const mark = view.isSample ? 'Sample' : view.status === 'draft' ? 'Draft' : '';
  const status = STATUS[view.status];
  const initials = (company.name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <article
      className={cn('payslip-print relative overflow-hidden bg-white text-slate-900 rounded-lg border border-slate-200 shadow-sm', className)}
      aria-label={`Salary slip ${period.label} for ${employee.name}`}
    >
      {mark && (
        <span
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center text-[7rem] sm:text-[9rem] font-black text-slate-100 -rotate-[24deg] tracking-widest"
        >
          {mark}
        </span>
      )}

      <div className="relative p-6 sm:p-8 space-y-6">
        {/* Company and document title */}
        <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5">
          <div className="flex items-start gap-3 min-w-0">
            {company.logoUrl ? (
              <img src={company.logoUrl} alt="" className="w-12 h-12 rounded-lg object-contain border border-slate-200" />
            ) : (
              <span className="w-12 h-12 shrink-0 rounded-lg bg-[#00C471] text-white grid place-items-center font-extrabold">{initials}</span>
            )}
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold leading-tight">{company.name}</h2>
              {company.legalName && company.legalName !== company.name && <p className="text-xs text-slate-500">{company.legalName}</p>}
              {company.address && <p className="text-xs text-slate-500 mt-0.5">{company.address}</p>}
              <p className="text-xs text-slate-500">
                {[company.phone, company.email, company.website].filter(Boolean).join('  |  ')}
              </p>
              {company.ntn && <p className="text-xs text-slate-500">NTN {company.ntn}</p>}
            </div>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-sm font-bold text-[#049856]">Salary slip</p>
            <p className="text-2xl font-extrabold leading-tight">{period.label}</p>
            <p className="text-xs text-slate-500 tabular-nums">{view.reference}</p>
            {status && !view.isSample && (
              <span className={cn('inline-block mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1', status.cls)}>{status.label}</span>
            )}
          </div>
        </header>

        <div className="h-0.5 bg-[#00C471]" />

        {/* Employee and pay details */}
        <section className="grid sm:grid-cols-2 gap-x-10 gap-y-4">
          <div>
            <h3 className="text-[13px] font-bold mb-1">Employee</h3>
            <dl>
              <Field label="Name" value={employee.name} />
              <Field label="Employee code" value={employee.code} />
              <Field label="Designation" value={employee.designation} />
              <Field label="Department" value={employee.department} />
              <Field label="Date of joining" value={day(employee.joiningDate)} />
              <Field label="CNIC" value={employee.cnic} />
            </dl>
          </div>
          <div>
            <h3 className="text-[13px] font-bold mb-1">Pay details</h3>
            <dl>
              <Field label="Pay period" value={period.start ? `${day(period.start)} – ${day(period.end)}` : period.label} />
              <Field label={payment.paidAt ? 'Paid on' : 'Pay date'} value={day(period.payDate)} />
              <Field label="Payment method" value={METHOD[payment.method] || payment.method} />
              {payment.method === 'bank_transfer' && <Field label="Bank" value={payment.bankName} />}
              {payment.method === 'bank_transfer' && <Field label="Account" value={payment.account} />}
              {payment.reference && <Field label="Reference" value={payment.reference} />}
            </dl>
          </div>
        </section>

        {/* Attendance */}
        <section aria-label="Attendance" className="grid grid-cols-2 sm:grid-cols-5 rounded-lg bg-slate-50 border border-slate-100 divide-x divide-slate-100">
          {[
            ['Working days', attendance.workingDays],
            ['Days present', attendance.presentDays],
            ['Unpaid leave', attendance.unpaidLeaveDays],
            ['Late deductions', attendance.lateDeductionDays],
            ['Overtime hours', attendance.overtimeHours]
          ].map(([label, value]) => (
            <div key={label} className="px-3 py-2.5 text-center">
              <p className="text-[11px] text-slate-500">{label}</p>
              <p className="text-base font-bold tabular-nums">{value ?? '—'}</p>
            </div>
          ))}
        </section>

        {/* Earnings | Deductions */}
        <section className="grid sm:grid-cols-2 gap-x-10 gap-y-6">
          <Ledger title="Earnings" items={view.earnings} totalLabel="Gross earnings" total={view.grossPay} tone="text-emerald-700" />
          <Ledger title="Deductions" items={view.deductions} totalLabel="Total deductions" total={view.totalDeductions} tone="text-rose-700" />
        </section>

        {/* Net pay: the one number that matters */}
        <section className="relative rounded-lg bg-emerald-50 border border-emerald-100 pl-6 pr-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="absolute left-0 top-0 bottom-0 w-1.5 rounded-l-lg bg-[#00C471]" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-emerald-800">Net pay</p>
            <p className="text-3xl font-extrabold tabular-nums tracking-tight">
              {company.currency} {amt(view.netPay)}
            </p>
          </div>
          <p className="text-xs italic text-emerald-800 sm:max-w-[45%] sm:text-right">{view.netInWords}</p>
        </section>

        {/* Employer contributions and year to date */}
        <section className="grid sm:grid-cols-2 gap-x-10 gap-y-4 text-[13px]">
          <div>
            <h3 className="font-bold">Employer contributions</h3>
            <p className="text-[11px] text-slate-400 mb-1">Paid by the company, not deducted from your pay</p>
            {[
              ['EOBI', ec.eobi],
              ['Provident fund', ec.providentFund],
              ['Social security (PESSI)', ec.pessi]
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1">
                <span className="text-slate-600">{k}</span>
                <span className="tabular-nums font-medium">{amt(v)}</span>
              </div>
            ))}
          </div>
          <div>
            <h3 className="font-bold">Year to date, {period.year}</h3>
            <p className="text-[11px] text-slate-400 mb-1">
              {ytd?.months ? `${ytd.months} released month${ytd.months === 1 ? '' : 's'}, including this one` : 'No released months yet'}
            </p>
            {[
              ['Gross earnings', ytd?.gross],
              ['Income tax withheld', ytd?.tax],
              ['Net pay received', ytd?.net]
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1">
                <span className="text-slate-600">{k}</span>
                <span className="tabular-nums font-medium">{amt(v)}</span>
              </div>
            ))}
          </div>
        </section>

        <footer className="border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500 space-y-1">
          <p>
            Income tax is withheld under section 149 of the Income Tax Ordinance, 2001. EOBI is contributed under the Employees’ Old-Age Benefits
            Act, 1976. This is a computer-generated document and needs no signature. Report any discrepancy to HR within 7 days.
          </p>
          <p className="text-slate-400 tabular-nums">
            {view.reference} · generated {new Date(view.generatedAt).toLocaleString('en-GB')}
          </p>
        </footer>
      </div>

      <style>{`@media print {
        body * { visibility: hidden !important; }
        .payslip-print, .payslip-print * { visibility: visible !important; }
        .payslip-print { position: absolute; inset: 0 auto auto 0; width: 100%; border: 0; box-shadow: none; }
        @page { size: A4; margin: 12mm; }
      }`}</style>
    </article>
  );
}
