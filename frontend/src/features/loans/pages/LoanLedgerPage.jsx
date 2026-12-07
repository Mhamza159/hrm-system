/**
 * @file LoanLedgerPage.jsx
 * @description The company's loan book: what is owed, lent and recovered; lending against recovery
 * by month; what the next payrolls will recover; exposure by department and type; overdue
 * installments; and the full ledger with filters, paging, CSV export, details and repayments.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Download, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { cn } from '../../../lib/utils.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { loansApi, useGetLoansQuery, useGetLoanLedgerSummaryQuery, useGetLoanLedgerAnalyticsQuery } from '../loansApi.js';
import { LoanScheduleDrawer } from '../components/LoanScheduleDrawer.jsx';
import { EarlyPrepaymentModal } from '../components/EarlyPrepaymentModal.jsx';
import { LendingChart, ForecastChart, Panel, ShareBars } from '../components/ledgerCharts.jsx';
import {
  Avatar,
  LoanStatus,
  TypeTag,
  Progress,
  CountUp,
  StaggerList,
  StaggerItem,
  STATUS,
  TYPE,
  btn,
  cardCls,
  inputCls,
  pkr,
  monthName,
  day,
  personName
} from '../components/loanParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const LIMIT = 20;
const selectCls = cn(inputCls, 'h-9 w-auto cursor-pointer pr-8 text-[13px]');

function toCsv(rows) {
  const cols = [
    ['Loan ID', (l) => l.loanId],
    ['Type', (l) => TYPE[l.type]],
    ['Employee', (l) => personName(l.employeeId)],
    ['Employee code', (l) => l.employeeId?.employeeCode],
    ['Department', (l) => l.employeeId?.departmentId?.name],
    ['Status', (l) => STATUS[l.status]?.label || l.status],
    ['Principal (PKR)', (l) => l.amount / 100],
    ['Repaid (PKR)', (l) => (l.totalRepaid || 0) / 100],
    ['Outstanding (PKR)', (l) => (l.status === 'active' ? l.remainingBalance / 100 : 0)],
    ['Monthly (PKR)', (l) => l.monthlyInstallment / 100],
    ['Months', (l) => l.repaymentTenureMonths],
    ['First deduction', (l) => l.effectiveStartMonth],
    ['Requested', (l) => day(l.createdAt)],
    ['Approved', (l) => (l.adminApproval?.approvedAt ? day(l.adminApproval.approvedAt) : '')]
  ];
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, get]) => esc(get(r))).join(','))].join('\n');
}

export function LoanLedgerPage() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState(null);
  const [prepaying, setPrepaying] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { ...(debounced ? { search: debounced } : {}), ...(status ? { status } : {}), ...(type ? { type } : {}), ...(departmentId ? { departmentId } : {}) };
  const summaryQ = useGetLoanLedgerSummaryQuery();
  const analyticsQ = useGetLoanLedgerAnalyticsQuery({ months: 12 });
  const loansQ = useGetLoansQuery({ page, limit: LIMIT, ...filters });
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const [fetchLoans] = loansApi.endpoints.getLoans.useLazyQuery();

  const s = summaryQ.data?.data;
  const a = analyticsQ.data?.data;
  const loans = loansQ.currentData?.data || [];
  const meta = loansQ.currentData?.meta || {};
  const departments = Array.isArray(deptRes?.data) ? deptRes.data : [];

  const overdueTotal = (a?.overdue || []).reduce((t, o) => t + o.amount, 0);
  const recoveryRate = s?.totalDisbursedPaisa ? Math.round((s.totalRepaidPaisa / s.totalDisbursedPaisa) * 100) : 0;

  const deptRows = useMemo(() => (a?.byDepartment || []).slice(0, 6).map((d) => ({ key: d.department, label: d.department, sub: `${d.accounts} account${d.accounts === 1 ? '' : 's'}`, value: d.outstanding })), [a]);
  const typeRows = a
    ? [
        { key: 'loan', label: 'Loans', sub: `${a.byType.loan.count} lent`, value: a.byType.loan.outstanding, tone: 'blue' },
        { key: 'advance', label: 'Salary advances', sub: `${a.byType.advance.count} lent`, value: a.byType.advance.outstanding, tone: 'orange' }
      ].filter((r) => r.value > 0)
    : [];

  if (summaryQ.isLoading && analyticsQ.isLoading && !s) return <ScreenSkeleton variant="table" />;

  const refresh = () => {
    summaryQ.refetch();
    analyticsQ.refetch();
    loansQ.refetch();
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = [];
      for (let p = 1; p <= 50; p++) {
        const res = await fetchLoans({ page: p, limit: 100, ...filters }).unwrap();
        all.push(...(res.data || []));
        if (p >= (res.meta?.totalPages || 1)) break;
      }
      const blob = new Blob([`﻿${toCsv(all)}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: `loan_ledger_${new Date().toISOString().slice(0, 10)}.csv` });
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('The ledger could not be exported. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const kpis = [
    { label: 'Owed to the company', value: s?.totalOutstandingPaisa, sub: `${s?.activeAccountsCount || 0} account${s?.activeAccountsCount === 1 ? '' : 's'} repaying` },
    { label: 'Lent in total', value: s?.totalDisbursedPaisa, sub: `${a?.averageLoanPaisa ? `${pkr(a.averageLoanPaisa)} on average` : 'No loans yet'}` },
    { label: 'Recovered', value: s?.totalRepaidPaisa, sub: `${recoveryRate}% of what was lent` },
    { label: `Due ${a ? monthName(a.openPayrollMonth) : 'next payroll'}`, value: a?.upcoming?.[0]?.amount, sub: `${a?.upcoming?.[0]?.accounts || 0} accounts, next payroll` },
    { label: 'Overdue', value: overdueTotal, sub: a?.overdue?.length ? `${a.overdue.length} account${a.overdue.length === 1 ? '' : 's'} behind` : 'Nothing overdue', warn: overdueTotal > 0 }
  ];

  const anyFilter = search || status || type || departmentId;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company ledger"
        description="Every loan and salary advance the company has given, what is still owed, and what payroll will recover next."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refresh} isFetching={summaryQ.isFetching || analyticsQ.isFetching || loansQ.isFetching} />
            <button type="button" className={btn.quiet} onClick={exportCsv} disabled={exporting}>
              <Download className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>
        }
      />

      {/* Headline figures */}
      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden md:grid-cols-3 xl:grid-cols-5')}>
        {kpis.map((k, i) => (
          <StaggerItem
            as="div"
            key={k.label}
            className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i === 2 && 'max-md:border-l-0', i >= 2 && 'max-md:border-t', i >= 3 && 'md:max-xl:border-t', i === 3 && 'md:max-xl:border-l-0')}
          >
            <dt className="text-xs text-slate-500 dark:text-slate-400">{k.label}</dt>
            <dd className={cn('mt-1 text-xl font-bold tracking-tight', k.warn ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
              PKR <CountUp value={(k.value || 0) / 100} format={(v) => v.toLocaleString('en-PK')} />
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{k.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      {a && (
        <>
          <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
            <LendingChart trend={a.trend} />
            <div className="grid gap-4">
              <ForecastChart upcoming={a.upcoming} />
              {a.awaitingPayout.count > 0 && (
                <p className={cn(cardCls, 'px-5 py-3 text-xs text-violet-800 dark:text-violet-300')}>
                  {pkr(a.awaitingPayout.amount)} across {a.awaitingPayout.count} approved request{a.awaitingPayout.count === 1 ? '' : 's'} is paid out with the next payroll.
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Owed by department" subtitle="Outstanding balance, largest first">
              <ShareBars rows={deptRows} empty="Nobody owes anything." />
            </Panel>
            <Panel
              title="Loans and advances"
              subtitle={`Average ${a.averageTenureMonths || 0} months to repay${a.approvalRatePct !== null ? `, ${a.approvalRatePct}% of decided requests approved` : ''}`}
            >
              <ShareBars rows={typeRows} empty="Nothing is outstanding." />
            </Panel>
            <Panel title={a.overdue.length ? 'Overdue installments' : 'Largest balances'} subtitle={a.overdue.length ? 'Recovered with the next open payroll' : 'Who owes the most right now'}>
              <StaggerList className="divide-y divide-slate-100 px-2 pb-2 dark:divide-[#1A3125]">
                {(a.overdue.length ? a.overdue : a.topExposures).slice(0, 5).map((r) => (
                  <StaggerItem key={r._id}>
                    <button type="button" onClick={() => setDetailId(r._id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer">
                      <Avatar name={r.employee?.name} src={r.employee?.avatar} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{r.employee?.name || 'Employee'}</span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {r.loanId}
                          {a.overdue.length ? `, ${r.installments} installment${r.installments === 1 ? '' : 's'} since ${monthName(r.since)}` : `, ${r.repaidPct}% repaid`}
                        </span>
                      </span>
                      <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', a.overdue.length ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
                        {pkr(a.overdue.length ? r.amount : r.remainingBalance)}
                      </span>
                    </button>
                  </StaggerItem>
                ))}
                {!a.overdue.length && !a.topExposures.length && <p className="px-3 py-8 text-center text-sm text-slate-400">Nobody owes anything.</p>}
              </StaggerList>
            </Panel>
          </div>
        </>
      )}

      {/* The ledger */}
      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-[#1A3125] lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">All loans and advances</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{meta.total ?? 0} record{meta.total === 1 ? '' : 's'}{anyFilter ? ' match these filters' : ''}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" aria-label="Search the ledger" placeholder="Name, code or loan ID" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
            </div>
            <Select aria-label="Type" value={type} onChange={(e) => (setType(e.target.value), setPage(1))} className={selectCls}>
              <option value="">All types</option>
              <option value="loan">Loans</option>
              <option value="advance">Salary advances</option>
            </Select>
            <Select aria-label="Status" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className={selectCls}>
              <option value="">All statuses</option>
              {Object.entries(STATUS)
                .filter(([k]) => k !== 'approved')
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
            </Select>
            <Select aria-label="Department" value={departmentId} onChange={(e) => (setDepartmentId(e.target.value), setPage(1))} className={selectCls}>
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </Select>
            {anyFilter && (
              <button
                type="button"
                className={btn.ghost}
                onClick={() => {
                  setSearch('');
                  setStatus('');
                  setType('');
                  setDepartmentId('');
                  setPage(1);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <caption className="sr-only">Company loan ledger</caption>
            <thead className="bg-slate-50/70 text-xs text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
              <tr>
                <th scope="col" className="px-5 py-2.5 text-left font-semibold">Employee</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Loan</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Principal</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Monthly</th>
                <th scope="col" className="w-48 px-3 py-2.5 text-left font-semibold">Repaid</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Outstanding</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Status</th>
                <th scope="col" className="px-5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            {loansQ.isFetching && !loans.length ? (
              <tbody>
                {Array.from({ length: 5 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-5 py-3">
                      <div className="h-8 animate-pulse rounded bg-slate-100 dark:bg-[#13221B]" />
                    </td>
                  </tr>
                ))}
              </tbody>
            ) : loans.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center text-sm text-slate-500">
                    {anyFilter ? 'Nothing matches these filters.' : 'No loans or advances have been requested yet.'}
                  </td>
                </tr>
              </tbody>
            ) : (
              <StaggerList as="tbody" key={`${page}-${debounced}-${status}-${type}-${departmentId}`} className={cn(loansQ.isFetching && 'opacity-70')}>
                {loans.map((l) => {
                  const emp = l.employeeId || {};
                  const pct = l.amount ? Math.min(100, Math.round(((l.totalRepaid || 0) / l.amount) * 100)) : 0;
                  const lent = ['active', 'closed'].includes(l.status);
                  return (
                    <StaggerItem as="tr" key={l._id} className="border-t border-slate-100 hover:bg-slate-50/60 dark:border-[#1A3125] dark:hover:bg-[#13221B]/50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={personName(emp)} src={emp.avatar} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">{personName(emp)}</p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[emp.employeeCode, emp.departmentId?.name].filter(Boolean).join(', ')}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{l.loanId}</p>
                        <TypeTag type={l.type} />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(l.amount)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {pkr(l.monthlyInstallment)}
                        <span className="block text-xs text-slate-400">× {l.repaymentTenureMonths}</span>
                      </td>
                      <td className="px-3 py-3">
                        {lent ? (
                          <>
                            <div className="flex justify-between text-xs">
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">{pkr(l.totalRepaid)}</span>
                              <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{pct}%</span>
                            </div>
                            <Progress value={pct} className="mt-1" label={`${l.loanId} repaid`} />
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className={cn('px-3 py-3 text-right font-semibold tabular-nums', l.status === 'active' && l.remainingBalance > 0 ? 'text-slate-900 dark:text-white' : 'text-slate-400')}>
                        {l.status === 'active' ? pkr(l.remainingBalance) : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <LoanStatus status={l.status} />
                        {l.disbursement?.status === 'pending' && <span className="mt-1 block text-[11px] text-violet-700 dark:text-violet-300">Paid with next salary</span>}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1.5">
                          {l.status === 'active' && l.remainingBalance > 0 && l.disbursement?.status !== 'pending' && (
                            <Can I="loan.prepay" a="Loan">
                              <button type="button" className={btn.ghost} onClick={() => setPrepaying(l)}>
                                Record repayment
                              </button>
                            </Can>
                          )}
                          <button type="button" className={btn.ghost} onClick={() => setDetailId(l._id)} aria-label={`Details of ${l.loanId}`}>
                            Details <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </StaggerItem>
                  );
                })}
              </StaggerList>
            )}
          </table>
        </div>

        {(meta.totalPages || 1) > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
            <span>
              Page {meta.page} of {meta.totalPages}
            </span>
            <div className="flex gap-2">
              <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button type="button" className={btn.quiet} disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {a?.overdue?.length > 0 && (
        <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
          Overdue installments are months whose payroll was released without recovering them, for example when the employee had no payslip. Payroll recovers them with the next open month, never more than the payslip can bear.
        </p>
      )}

      <LoanScheduleDrawer loanId={detailId} onClose={() => setDetailId(null)} onPrepayClick={(l) => setPrepaying(l)} />
      <EarlyPrepaymentModal isOpen={Boolean(prepaying)} loan={prepaying} onClose={() => setPrepaying(null)} />
    </div>
  );
}

export default LoanLedgerPage;
