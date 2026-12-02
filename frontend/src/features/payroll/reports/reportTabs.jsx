/**
 * @file reportTabs.jsx
 * @description The five payroll report views. Summary, Departments and Runs share the summary
 * response; Register and Statutory fetch their own. Every table can be exported as CSV.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ArrowRight, CircleDashed } from 'lucide-react';
import { toast } from 'sonner';
import { useGetPayrollRegisterQuery, useLazyGetPayrollRegisterQuery, useGetStatutoryReportQuery } from '../payrollApi.js';
import { RunStatusBadge, Pager, MONTHS } from '../components/PayrollParts.jsx';
import {
  Panel,
  ShareBars,
  MonthlyCostChart,
  ReportTable,
  ExportButton,
  Delta,
  downloadCsv,
  pkr,
  amt,
  ym,
  monthLabel,
  rangeLabel,
  EARNING_LABELS,
  DEDUCTION_LABELS
} from './reportParts.jsx';
import { cn } from '../../../lib/utils.js';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const METHOD = { bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque' };
const fileStem = (period) => `${ym(period.from)}_to_${ym(period.to)}`;
const Loading = () => <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" aria-busy="true" />;

/* ------------------------------------------------------------------ Summary */

export function SummaryTab({ data }) {
  const { totals: t, previous: p, monthly, period } = data;
  const monthsWithPay = monthly.filter((m) => m.slips > 0).length || 1;
  const avgHeadcount = Math.round(monthly.reduce((a, m) => a + m.employees, 0) / monthsWithPay);
  const prevAvg = p.slips ? Math.round(p.slips / Math.max(1, period.months)) : 0;

  const kpis = [
    { label: 'Cost to company', value: t.employerCost, before: p.employerCost, hint: 'Gross pay + employer contributions', neutral: true, strong: true },
    { label: 'Gross pay', value: t.gross, before: p.gross, neutral: true },
    { label: 'Net paid to employees', value: t.net, before: p.net, neutral: true },
    { label: 'Income tax withheld', value: t.tax, before: p.tax, neutral: true },
    { label: 'Employer contributions', value: t.employerContributions, before: p.employerContributions, hint: 'EOBI, provident fund, social security', neutral: true },
    { label: 'Average headcount', value: avgHeadcount, before: prevAvg, plain: true, hint: `${t.employees} ${t.employees === 1 ? 'person' : 'people'} paid in total` }
  ];

  const earnings = data.earnings.map((e) => ({ key: e.category, label: EARNING_LABELS[e.category] || e.category, value: e.amount }));
  const deductions = data.deductions.map((d) => ({ key: d.category, label: DEDUCTION_LABELS[d.category] || d.category, value: d.amount }));
  const depts = data.departments.slice(0, 6).map((d) => ({ key: d._id || d.name, label: d.name, value: d.employerCost }));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {kpis.map((k, i) => (
          <div
            key={k.label}
            className={cn(
              'px-4 py-3.5 border-slate-100 dark:border-slate-800',
              i > 0 && 'border-l',
              i >= 2 && 'max-md:border-t',
              i === 2 && 'max-md:border-l-0',
              i === 4 && 'max-md:border-l-0',
              i >= 3 && 'md:max-xl:border-t',
              i === 3 && 'md:max-xl:border-l-0',
              k.strong && 'bg-emerald-50/60 dark:bg-emerald-950/20'
            )}
          >
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</p>
            <p className={cn('mt-0.5 font-extrabold tabular-nums text-slate-900 dark:text-white', k.strong ? 'text-lg' : 'text-base')}>
              {k.plain ? k.value : pkr(k.value)}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
              <Delta now={k.value} before={k.before} goodWhenUp={k.neutral ? null : true} />
              {k.hint && <span className="text-[11px] text-slate-400">{k.hint}</span>}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 -mt-3">
        Changes compare with {rangeLabel(data.previousPeriod.from, data.previousPeriod.to)}, the {period.months}-month period before.
      </p>

      <MonthlyCostChart monthly={monthly} />

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Earnings by type" subtitle={`What made up ${pkr(t.gross)} of gross pay`}>
          <ShareBars items={earnings} total={t.gross} />
        </Panel>
        <Panel title="Deductions by type" subtitle={`${pkr(t.deductions)} withheld from employees’ pay`}>
          <ShareBars items={deductions} total={t.deductions} tone="bg-[#257de0] dark:bg-[#338ced]" />
        </Panel>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Cost by department" subtitle="Cost to company, largest first">
          <ShareBars items={depts} total={t.employerCost} tone="bg-[#f47230] dark:bg-[#e76624]" />
        </Panel>
        <Panel
          title="Overtime"
          subtitle={`${t.overtimeHours.toLocaleString('en-PK')} hours paid at ${pkr(t.overtimePay)}`}
        >
          <ReportTable
            caption="Employees with the most overtime"
            rows={data.overtime}
            rowKey={(r) => r.employeeId}
            empty="No overtime was paid in this period."
            columns={[
              { key: 'name', label: 'Employee', get: (r) => r.name, render: (r) => <span><b className="font-semibold text-slate-900 dark:text-white">{r.name}</b> <span className="text-slate-400">{r.code}</span></span> },
              { key: 'dept', label: 'Department', get: (r) => r.department || '—' },
              { key: 'hours', label: 'Hours', num: true, get: (r) => r.hours.toLocaleString('en-PK') },
              { key: 'pay', label: 'Overtime pay', money: true, get: (r) => r.pay }
            ]}
          />
          <div className="grid grid-cols-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="px-4 py-3">
              <p className="text-slate-500">Unpaid leave deducted</p>
              <p className="font-bold text-slate-900 dark:text-white tabular-nums">{t.unpaidLeaveDays.toLocaleString('en-PK')} days</p>
            </div>
            <div className="px-4 py-3 border-l border-slate-100 dark:border-slate-800">
              <p className="text-slate-500">Late-arrival deductions</p>
              <p className="font-bold text-slate-900 dark:text-white tabular-nums">{t.lateDays.toLocaleString('en-PK')} days</p>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- Departments */

export function DepartmentsTab({ data }) {
  const { departments, totals, period } = data;
  const cols = [
    { key: 'name', label: 'Department', get: (r) => r.name, render: (r) => <b className="font-semibold text-slate-900 dark:text-white">{r.name}</b> },
    { key: 'employees', label: 'Employees', num: true, get: (r) => r.employees },
    { key: 'gross', label: 'Gross pay', money: true, get: (r) => r.gross },
    { key: 'deductions', label: 'Deductions', money: true, get: (r) => r.deductions },
    { key: 'net', label: 'Net pay', money: true, get: (r) => r.net },
    { key: 'tax', label: 'Income tax', money: true, get: (r) => r.tax },
    { key: 'ec', label: 'Employer contrib.', money: true, get: (r) => r.employerContributions },
    { key: 'cost', label: 'Cost to company', money: true, get: (r) => r.employerCost, className: 'font-semibold' },
    { key: 'share', label: 'Share', num: true, get: (r) => (totals.employerCost ? `${((r.employerCost / totals.employerCost) * 100).toFixed(1)}%` : '—') },
    { key: 'perHead', label: 'Avg monthly cost / person', money: true, get: (r) => (r.slips ? Math.round(r.employerCost / r.slips) : 0) }
  ];
  return (
    <div className="space-y-5">
      <Panel title="Cost to company by department" subtitle="Where payroll money goes">
        <ShareBars items={departments.map((d) => ({ key: d._id || d.name, label: d.name, value: d.employerCost }))} total={totals.employerCost} tone="bg-[#f47230] dark:bg-[#e76624]" />
      </Panel>
      <Panel
        title="Department payroll"
        subtitle={`${departments.length} departments, ${rangeLabel(period.from, period.to)}`}
        actions={<ExportButton disabled={!departments.length} onClick={() => downloadCsv(`payroll_departments_${fileStem(period)}.csv`, cols, departments)} />}
      >
        <ReportTable
          caption="Payroll by department"
          columns={cols}
          rows={departments}
          rowKey={(r) => r._id || r.name}
          totals={totals}
        />
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------- Runs & payments */

export function RunsTab({ data }) {
  const { monthly, period } = data;
  const paid = monthly.filter((m) => m.run?.status === 'paid');
  const pending = monthly.filter((m) => m.run && m.run.status !== 'paid');
  const missing = monthly.filter((m) => !m.run);
  const cols = [
    { key: 'month', label: 'Month', get: (r) => monthLabel(r), render: (r) => <b className="font-semibold text-slate-900 dark:text-white">{monthLabel(r)}</b> },
    { key: 'status', label: 'Status', get: (r) => r.run?.status || 'Not run', render: (r) => (r.run ? <RunStatusBadge status={r.run.status} /> : <span className="inline-flex items-center gap-1 text-slate-400"><CircleDashed className="w-3 h-3" /> Not run</span>) },
    { key: 'employees', label: 'Employees', num: true, get: (r) => r.run?.employees ?? '—' },
    { key: 'net', label: 'Net payable', money: true, get: (r) => r.run?.net || 0 },
    { key: 'approved', label: 'Approved on', get: (r) => day(r.run?.approvedAt) },
    { key: 'paid', label: 'Paid on', get: (r) => day(r.run?.paidAt) },
    { key: 'method', label: 'Method', get: (r) => METHOD[r.run?.paymentMethod] || '—' },
    { key: 'ref', label: 'Reference', get: (r) => r.run?.reference || '—' },
    {
      key: 'open',
      label: '',
      get: () => '',
      render: (r) =>
        r.run ? (
          <Link to={`/payroll/runs/${r.run._id}`} className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline print:hidden">
            Open <ArrowRight className="w-3 h-3" />
          </Link>
        ) : null
    }
  ];
  const stat = (label, n, net, cls) => (
    <div className="px-4 py-3">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={cn('text-base font-extrabold tabular-nums', cls)}>{n} month{n === 1 ? '' : 's'}</p>
      {net !== null && <p className="text-[11px] text-slate-500 tabular-nums">{pkr(net)}</p>}
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-x divide-slate-100 dark:divide-slate-800">
        {stat('Paid', paid.length, paid.reduce((a, m) => a + (m.run.net || 0), 0), 'text-emerald-700 dark:text-emerald-400')}
        {stat('Generated, not yet paid', pending.length, pending.reduce((a, m) => a + (m.run.net || 0), 0), 'text-amber-700 dark:text-amber-400')}
        {stat('No payroll run', missing.length, null, missing.length ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-white')}
      </div>
      <Panel
        title="Runs and payments"
        subtitle="Every month in the period, with when it was approved and how it was paid"
        actions={<ExportButton onClick={() => downloadCsv(`payroll_runs_${fileStem(period)}.csv`, cols.filter((c) => c.key !== 'open').map((c) => (c.key === 'net' ? c : { ...c, money: false })), monthly)} />}
      >
        <ReportTable caption="Payroll runs and payments" columns={cols} rows={monthly} rowKey={(r) => ym(r)} />
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------- Register */

const REG_COLS = [
  { key: 'code', label: 'Code', get: (r) => r.code, className: 'sticky left-0 bg-inherit' },
  { key: 'name', label: 'Employee', get: (r) => r.name, render: (r) => <span><b className="font-semibold text-slate-900 dark:text-white">{r.name}</b><span className="block text-[11px] text-slate-400">{[r.designation, r.department].filter(Boolean).join(' · ')}</span></span> },
  { key: 'days', label: 'Days', num: true, get: (r) => (r.workingDays ? `${r.presentDays ?? '—'}/${r.workingDays}` : '—') },
  { key: 'basic', label: 'Basic', money: true, get: (r) => r.basic },
  { key: 'allowances', label: 'Allowances', money: true, get: (r) => r.allowances },
  { key: 'overtime', label: 'Overtime', money: true, get: (r) => r.overtime },
  { key: 'bonus', label: 'Bonus & arrears', money: true, get: (r) => r.bonus },
  { key: 'encashment', label: 'Encashment', money: true, get: (r) => r.encashment },
  { key: 'reimbursement', label: 'Reimburse.', money: true, get: (r) => r.reimbursement },
  { key: 'gross', label: 'Gross', money: true, get: (r) => r.gross, className: 'font-semibold' },
  { key: 'tax', label: 'Income tax', money: true, get: (r) => r.tax },
  { key: 'eobi', label: 'EOBI', money: true, get: (r) => r.eobi },
  { key: 'pf', label: 'PF', money: true, get: (r) => r.pf },
  { key: 'attendance', label: 'Leave & late', money: true, get: (r) => r.attendance },
  { key: 'loans', label: 'Loans', money: true, get: (r) => r.loans },
  { key: 'other', label: 'Other', money: true, get: (r) => r.other },
  { key: 'deductions', label: 'Deductions', money: true, get: (r) => r.deductions },
  { key: 'net', label: 'Net pay', money: true, get: (r) => r.net, className: 'font-bold text-slate-900 dark:text-white' },
  { key: 'ec', label: 'Employer contrib.', money: true, get: (r) => r.employerContributions }
];
const CSV_REG = [
  { label: 'Employee code', get: (r) => r.code },
  { label: 'Employee', get: (r) => r.name },
  { label: 'Department', get: (r) => r.department },
  { label: 'Designation', get: (r) => r.designation },
  { label: 'Working days', get: (r) => r.workingDays ?? '' },
  { label: 'Days present', get: (r) => r.presentDays ?? '' },
  { label: 'Unpaid leave days', get: (r) => r.unpaidLeaveDays },
  { label: 'Overtime hours', get: (r) => r.overtimeHours },
  ...REG_COLS.filter((c) => c.money).map((c) => ({ label: c.label, money: true, get: c.get })),
  { label: 'Slip status', get: (r) => r.status }
];

export function RegisterTab({ period, departmentId }) {
  const [month, setMonth] = useState(ym(period.to));
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setMonth(ym(period.to)), [period.to.year, period.to.month]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const [y, m] = month.split('-').map(Number);
  const params = { year: y, month: m, ...(departmentId ? { departmentId } : {}), ...(debounced ? { search: debounced } : {}) };
  const { currentData, isFetching, isError } = useGetPayrollRegisterQuery({ ...params, page, limit: 25 });
  const [fetchAll, { isFetching: exporting }] = useLazyGetPayrollRegisterQuery();
  const d = currentData?.data;

  const exportAll = async () => {
    try {
      const res = await fetchAll({ ...params, limit: 'all' }).unwrap();
      downloadCsv(`payroll_register_${month}.csv`, CSV_REG, res.data.rows);
    } catch {
      toast.error('The register could not be exported. Try again.');
    }
  };

  return (
    <Panel
      title={`Payroll register, ${MONTHS[m - 1]} ${y}`}
      subtitle={
        d?.run
          ? `Run ${d.run.status === 'paid' ? `paid on ${day(d.run.paidAt)}${d.run.paymentMethod ? ` by ${(METHOD[d.run.paymentMethod] || '').toLowerCase()}` : ''}` : d.run.status === 'approved' ? 'approved, not yet paid' : 'still in review, so not shown here'}`
          : 'Every employee paid in the month, line by line'
      }
      actions={
        <>
          <input
            type="month"
            aria-label="Register month"
            value={month}
            onChange={(e) => {
              if (e.target.value) {
                setMonth(e.target.value);
                setPage(1);
              }
            }}
            className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs text-slate-800 dark:text-slate-200"
          />
          <ExportButton onClick={exportAll} disabled={exporting || !d?.meta.totalDocs} label={exporting ? 'Exporting…' : 'Export CSV'} />
        </>
      }
    >
      <div className="px-4 pb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Search the register"
            placeholder="Search name, code or department"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-8 pl-9 pr-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/40"
          />
        </div>
        {d && <p className="text-xs text-slate-500">Totals cover all {d.meta.totalDocs} employees, not just this page. Amounts in PKR.</p>}
      </div>
      {isError ? (
        <p className="px-4 pb-6 text-sm text-rose-600">The register could not be loaded.</p>
      ) : !d ? (
        <div className="px-4 pb-4">
          <div className="h-48 rounded-lg bg-slate-50 dark:bg-slate-800/50 animate-pulse" />
        </div>
      ) : (
        <div className={cn('transition-opacity', isFetching && 'opacity-60')}>
          <ReportTable
            caption={`Payroll register ${MONTHS[m - 1]} ${y}`}
            columns={REG_COLS}
            rows={d.rows}
            rowKey={(r) => r.slipId}
            totals={d.totals}
            empty={debounced ? `No employee matches “${debounced}”.` : 'No released payroll for this month.'}
          />
          <div className="px-4 pb-3">
            <Pager page={page} limit={25} total={d.meta.totalDocs} onPage={setPage} />
          </div>
        </div>
      )}
    </Panel>
  );
}

/* --------------------------------------------------------------- Statutory */

export function StatutoryTab({ period, departmentId }) {
  const { currentData, isFetching, isError } = useGetStatutoryReportQuery({ from: ym(period.from), to: ym(period.to), ...(departmentId ? { departmentId } : {}) });
  const d = currentData?.data;
  const monthCols = useMemo(
    () => [
      { key: 'month', label: 'Month', get: (r) => monthLabel(r), render: (r) => <b className="font-semibold text-slate-900 dark:text-white">{monthLabel(r)}</b> },
      { key: 'slips', label: 'Employees', num: true, get: (r) => r.slips },
      { key: 'taxpayers', label: 'Taxed', num: true, get: (r) => r.taxpayers },
      { key: 'gross', label: 'Gross salary', money: true, get: (r) => r.gross },
      { key: 'tax', label: 'Income tax', money: true, get: (r) => r.tax, className: 'font-semibold' },
      { key: 'eobiEmployee', label: 'EOBI employee', money: true, get: (r) => r.eobiEmployee },
      { key: 'eobiEmployer', label: 'EOBI employer', money: true, get: (r) => r.eobiEmployer },
      { key: 'eobiTotal', label: 'EOBI total', money: true, get: (r) => r.eobiEmployee + r.eobiEmployer, className: 'font-semibold' },
      { key: 'pfEmployee', label: 'PF employee', money: true, get: (r) => r.pfEmployee },
      { key: 'pfEmployer', label: 'PF employer', money: true, get: (r) => r.pfEmployer },
      { key: 'pessi', label: 'Social security', money: true, get: (r) => r.pessi }
    ],
    []
  );
  const empCols = [
    { key: 'code', label: 'Code', get: (r) => r.code },
    { key: 'name', label: 'Employee', get: (r) => r.name, render: (r) => <span><b className="font-semibold text-slate-900 dark:text-white">{r.name}</b><span className="block text-[11px] text-slate-400">{r.department}</span></span> },
    { key: 'months', label: 'Months', num: true, get: (r) => r.months },
    { key: 'gross', label: 'Gross salary', money: true, get: (r) => r.gross },
    { key: 'tax', label: 'Income tax', money: true, get: (r) => r.tax, className: 'font-semibold' },
    { key: 'eobiEmployee', label: 'EOBI employee', money: true, get: (r) => r.eobiEmployee },
    { key: 'eobiEmployer', label: 'EOBI employer', money: true, get: (r) => r.eobiEmployer },
    { key: 'pfEmployee', label: 'PF employee', money: true, get: (r) => r.pfEmployee },
    { key: 'pfEmployer', label: 'PF employer', money: true, get: (r) => r.pfEmployer }
  ];

  if (isError) return <p className="text-sm text-rose-600">The statutory report could not be loaded.</p>;
  if (!d) return <Loading />;
  const t = d.totals;
  const tiles = [
    ['Income tax withheld', t.tax, 'Section 149, Income Tax Ordinance 2001'],
    ['EOBI contributions', t.eobiEmployee + t.eobiEmployer, `${amt(t.eobiEmployee)} employee + ${amt(t.eobiEmployer)} employer`],
    ['Provident fund', t.pfEmployee + t.pfEmployer, `${amt(t.pfEmployee)} employee + ${amt(t.pfEmployer)} employer`],
    ['Social security', t.pessi, 'Employer contribution']
  ];
  const empTotals = d.employees.reduce((a, e) => {
    empCols.filter((c) => c.money).forEach((c) => (a[c.key] = (a[c.key] || 0) + c.get(e)));
    return a;
  }, {});

  return (
    <div className={cn('space-y-5 transition-opacity', isFetching && 'opacity-60')}>
      <div className="grid grid-cols-2 xl:grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {tiles.map(([label, v, hint], i) => (
          <div key={label} className={cn('px-4 py-3.5 border-slate-100 dark:border-slate-800', i % 2 === 1 && 'border-l', i >= 2 && 'max-xl:border-t', i === 2 && 'xl:border-l')}>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">{pkr(v)}</p>
            <p className="text-[11px] text-slate-400">{hint}</p>
          </div>
        ))}
      </div>
      <Panel
        title="Monthly statutory deductions"
        subtitle="What to deposit with FBR, EOBI and the provident fund for each month"
        actions={<ExportButton onClick={() => downloadCsv(`statutory_monthly_${fileStem(d.period)}.csv`, monthCols, d.monthly)} />}
      >
        <ReportTable caption="Monthly statutory deductions" columns={monthCols} rows={d.monthly} rowKey={(r) => ym(r)} totals={t} />
      </Panel>
      <Panel
        title="Withholding by employee"
        subtitle="For annual withholding statements and tax certificates"
        actions={<ExportButton disabled={!d.employees.length} onClick={() => downloadCsv(`statutory_employees_${fileStem(d.period)}.csv`, empCols, d.employees)} />}
      >
        <ReportTable caption="Withholding by employee" columns={empCols} rows={d.employees} rowKey={(r) => r.employeeId} totals={empTotals} empty="No released payroll in this period." />
      </Panel>
    </div>
  );
}

export { Loading };
