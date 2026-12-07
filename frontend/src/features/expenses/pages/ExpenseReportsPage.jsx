/**
 * @file ExpenseReportsPage.jsx
 * @description Expense report for a range of months: headline figures against the previous period,
 * spending by month, where claims stand, categories, departments, top claimants, approved claims
 * waiting to be paid, how fast claims move, policy flags, and every claim with CSV export.
 * Filters live in the URL so a view can be shared. The API limits data to what the viewer may see.
 */

import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, RotateCcw, Search } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { PersonRow } from '../../../components/common/Person.jsx';
import { CountUp, StaggerList, StaggerItem, Avatar, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetExpenseAnalyticsQuery, useGetExpenseCategoriesQuery } from '../expensesApi.js';
import ExpenseDetailDrawer from '../components/ExpenseDetailDrawer.jsx';
import { TrendChart, Panel, SegmentBar, RankBars, Delta, monthLong } from '../components/expenseCharts.jsx';
import { ExpenseStatusBadge, PolicyFlags, STATUS_META, FLAG, pkr, formatDay } from '../components/expenseUi.jsx';
import { Select } from '../../../components/common/Select.jsx';

const PAGE = 25;
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const back = (n) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  return ym(d);
};
const PRESETS = [
  { id: 'this', label: 'This month', from: () => back(0) },
  { id: '3m', label: 'Last 3 months', from: () => back(2) },
  { id: '6m', label: 'Last 6 months', from: () => back(5) },
  { id: 'ytd', label: 'This year', from: () => `${new Date().getFullYear()}-01` },
  { id: '12m', label: 'Last 12 months', from: () => back(11) }
];
const selectCls = cn(inputCls, 'h-9 w-auto cursor-pointer pr-8 text-[13px]');

function csv(rows) {
  const cols = [
    ['Claim', (c) => c.claimNumber],
    ['Employee', (c) => c.applicant?.employeeName],
    ['Employee code', (c) => c.applicant?.employeeCode],
    ['Department', (c) => c.applicant?.department],
    ['Category', (c) => c.categoryId?.name],
    ['Spent on', (c) => formatDay(c.expenseDate)],
    ['Submitted', (c) => formatDay(c.createdAt)],
    ['Status', (c) => STATUS_META[c.status]?.label || c.status],
    ['Claimed (PKR)', (c) => (c.amount / 100).toFixed(2)],
    ['Approved (PKR)', (c) => (['approved', 'reimbursed'].includes(c.status) ? ((c.approvedAmount ?? c.amount) / 100).toFixed(2) : '')],
    ['Paid by', (c) => (c.status === 'reimbursed' ? (c.reimbursement?.method === 'payroll' ? 'Payroll' : 'Direct') : '')],
    ['Flags', (c) => (c.policyFlags || []).map((f) => FLAG[f]?.label || f).join('; ')],
    ['Description', (c) => c.description]
  ];
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, get]) => esc(get(r))).join(','))].join('\n');
}

export default function ExpenseReportsPage() {
  const [params, setParams] = useSearchParams();
  const to = params.get('to') || back(0);
  const from = params.get('from') || back(5);
  const departmentId = params.get('dept') || '';
  const categoryId = params.get('cat') || '';
  const setParam = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [flag, setFlag] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const { currentData, isLoading, isFetching, error, refetch } = useGetExpenseAnalyticsQuery({ from, to, ...(departmentId ? { departmentId } : {}), ...(categoryId ? { categoryId } : {}) });
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 });
  const { data: catRes } = useGetExpenseCategoriesQuery();
  const d = currentData?.data;

  const claims = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (d?.claims || []).filter(
      (c) =>
        (!status || c.status === status) &&
        (!flag || (c.policyFlags || []).includes(flag)) &&
        (!term || [c.claimNumber, c.applicant?.employeeName, c.applicant?.employeeCode, c.applicant?.department, c.categoryId?.name, c.description].some((v) => (v || '').toLowerCase().includes(term)))
    );
  }, [d, q, status, flag]);

  if (isLoading && !d) return <ScreenSkeleton variant="table" />;

  const t = d?.totals || {};
  const p = d?.previous || {};
  const activePreset = PRESETS.find((x) => x.from() === from && to === back(0))?.id;
  const pages = Math.max(1, Math.ceil(claims.length / PAGE));
  const shown = claims.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);
  const range = from === to ? monthLong(from) : `${monthLong(from)} to ${monthLong(to)}`;

  const exportCsv = () => {
    const blob = new Blob([`﻿${csv(claims)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `expenses_${from}_to_${to}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  const kpis = [
    { label: 'Claimed', value: t.claimed / 100, money: true, delta: <Delta now={t.claimed} before={p.claimed} />, sub: `${t.claims || 0} claims by ${t.claimants || 0} people` },
    { label: 'Approved', value: t.approved / 100, money: true, delta: <Delta now={t.approved} before={p.approved} />, sub: t.reduced ? `${pkr(t.reduced)} cut from claims` : 'nothing cut from claims' },
    { label: 'Paid', value: t.reimbursed / 100, money: true, delta: <Delta now={t.reimbursed} before={p.reimbursed} />, sub: `${pkr(t.awaitingPayment)} approved, not paid yet` },
    { label: 'In review', value: t.pending / 100, money: true, sub: `${(d?.statusCounts?.pending_manager || 0) + (d?.statusCounts?.pending_admin || 0)} claims waiting` },
    {
      label: 'Approval rate',
      value: t.approvalRatePct ?? 0,
      suffix: '%',
      delta: t.approvalRatePct !== null && p.approvalRatePct !== null ? <Delta now={t.approvalRatePct} before={p.approvalRatePct} goodWhenUp percent={false} /> : null,
      sub: t.approvalRatePct === null ? 'nothing decided yet' : `of decided claims; average ${pkr(t.averageClaim)}`
    }
  ];
  const sc = d?.statusCounts || {};
  const statusParts = [
    { key: 'review', label: 'In review', value: (sc.pending_manager || 0) + (sc.pending_admin || 0), cls: 'bg-violet-400' },
    { key: 'approved', label: 'Approved, unpaid', value: sc.approved || 0, cls: 'bg-teal-500' },
    { key: 'paid', label: 'Paid', value: sc.reimbursed || 0, cls: 'bg-cyan-500' },
    { key: 'rejected', label: 'Rejected', value: sc.rejected || 0, cls: 'bg-red-400' },
    { key: 'cancelled', label: 'Withdrawn', value: sc.cancelled || 0, cls: 'bg-slate-300 dark:bg-slate-600' }
  ];
  const method = d?.reimbursementMethod || { payroll: {}, direct: {} };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense reports"
        description={`Spending on expense claims, ${range}.`}
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            <button type="button" className={btn.quiet} onClick={exportCsv} disabled={!claims.length}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        }
      />

      {/* Filters */}
      <section className={cn(cardCls, 'flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between')}>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Period">
          {PRESETS.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={activePreset === x.id}
              onClick={() => setParam({ from: x.from(), to: back(0) })}
              className={cn('h-8 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer', activePreset === x.id ? 'bg-[#00C471] text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#13221B]')}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" aria-label="From month" value={from} max={to} onChange={(e) => e.target.value && setParam({ from: e.target.value })} className={cn(inputCls, 'h-9 w-auto text-[13px]')} />
          <span className="text-xs text-slate-400">to</span>
          <input type="month" aria-label="To month" value={to} min={from} max={back(0)} onChange={(e) => e.target.value && setParam({ to: e.target.value })} className={cn(inputCls, 'h-9 w-auto text-[13px]')} />
          <Select aria-label="Department" value={departmentId} onChange={(e) => setParam({ dept: e.target.value })} className={selectCls}>
            <option value="">All departments</option>
            {(Array.isArray(deptRes?.data) ? deptRes.data : []).map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Category" value={categoryId} onChange={(e) => setParam({ cat: e.target.value })} className={selectCls}>
            <option value="">All categories</option>
            {(catRes?.data || []).map((x) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </Select>
          {(departmentId || categoryId) && (
            <button type="button" className={btn.ghost} onClick={() => setParam({ dept: '', cat: '' })}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          )}
        </div>
      </section>

      {error ? (
        <div className={cn(cardCls, 'px-6 py-12 text-center')}>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{error?.data?.message || 'The report could not be produced'}</p>
          <button type="button" onClick={refetch} className={cn(btn.quiet, 'mt-3')}>
            Try again
          </button>
        </div>
      ) : (
        d && (
          <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-70')}>
            <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden md:grid-cols-3 xl:grid-cols-5')}>
              {kpis.map((k, i) => (
                <StaggerItem as="div" key={k.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i === 2 && 'max-md:border-l-0', i >= 2 && 'max-md:border-t', i >= 3 && 'md:max-xl:border-t', i === 3 && 'md:max-xl:border-l-0')}>
                  <dt className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    {k.label} {k.delta}
                  </dt>
                  <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {k.money && 'PKR '}
                    <CountUp value={k.value || 0} format={(v) => v.toLocaleString('en-PK')} />
                    {k.suffix}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{k.sub}</dd>
                </StaggerItem>
              ))}
            </StaggerList>
            <p className="-mt-3 text-xs text-slate-500 dark:text-slate-400">Changes compare with {monthLong(d.previousPeriod.from)} to {monthLong(d.previousPeriod.to)}.</p>

            <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
              <TrendChart trend={d.trend} />
              <div className="grid gap-4">
                <Panel title="Where claims stand" subtitle={`${t.claims + (sc.cancelled || 0)} claims in the period`}>
                  <div className="px-5 pb-5 pt-1">
                    <SegmentBar parts={statusParts} label="Claims by status" />
                  </div>
                </Panel>
                <Panel title="How fast claims move" subtitle="From submission">
                  <dl className="grid grid-cols-2 gap-3 px-5 pb-5 pt-1">
                    {[
                      ['To a first decision', d.processing.averageDaysToDecision],
                      ['To payment', d.processing.averageDaysToPayment]
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
                        <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
                        <dd className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{v === null ? '—' : `${v} day${v === 1 ? '' : 's'}`}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="By category" subtitle="Claimed, largest first">
                <RankBars rows={d.byCategory.slice(0, 8).map((c) => ({ key: c.name, label: c.name, sub: `${c.claims} claim${c.claims === 1 ? '' : 's'}`, value: c.claimed }))} empty="No claims." />
              </Panel>
              <Panel title="By department" subtitle="Claimed, largest first">
                <RankBars tone="emerald" rows={d.byDepartment.slice(0, 8).map((x) => ({ key: x.department, label: x.department, sub: `${x.claimants} ${x.claimants === 1 ? 'person' : 'people'}`, value: x.claimed }))} empty="No claims." />
              </Panel>
              <Panel title="Top claimants" subtitle="Most claimed in the period">
                {d.topClaimants.length === 0 ? (
                  <p className="px-5 py-10 text-center text-sm text-slate-400">No claims.</p>
                ) : (
                  <StaggerList className="divide-y divide-slate-100 px-2 pb-2 dark:divide-[#1A3125]">
                    {d.topClaimants.map((x, i) => (
                      <StaggerItem key={String(x.employeeId)} className="flex items-center gap-3 px-3 py-2">
                        <span className="w-4 text-xs font-semibold tabular-nums text-slate-400">{i + 1}</span>
                        <Avatar name={x.employeeName} src={x.avatar} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{x.employeeName}</span>
                          <span className="block truncate text-xs text-slate-500">{[x.department, `${x.claims} claim${x.claims === 1 ? '' : 's'}`].filter(Boolean).join(', ')}</span>
                        </span>
                        <span className="text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(x.claimed)}</span>
                      </StaggerItem>
                    ))}
                  </StaggerList>
                )}
              </Panel>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="Approved, not paid yet" subtitle="How long since approval">
                <ul className="space-y-2 px-5 pb-5 pt-1">
                  {d.awaitingPayment.map((b) => (
                    <li key={b.key} className={cn('flex items-center justify-between rounded-lg px-3 py-2.5', b.key === '30+' && b.count ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-slate-50 dark:bg-[#0A110D]')}>
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        {b.label} <span className="text-slate-400">({b.count})</span>
                      </span>
                      <span className={cn('text-[13px] font-semibold tabular-nums', b.key === '30+' && b.count ? 'text-amber-800 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>{pkr(b.amount)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title="How claims were paid" subtitle="Paid claims in the period">
                <div className="px-5 pb-5 pt-1">
                  <SegmentBar
                    label="Paid claims by method"
                    parts={[
                      { key: 'payroll', label: `With salary (${method.payroll.count || 0})`, value: method.payroll.amount || 0, display: pkr(method.payroll.amount), cls: 'bg-[#00b894] dark:bg-[#00a888]' },
                      { key: 'direct', label: `Directly (${method.direct.count || 0})`, value: method.direct.amount || 0, display: pkr(method.direct.amount), cls: 'bg-[#257de0] dark:bg-[#338ced]' }
                    ]}
                  />
                </div>
              </Panel>
              <Panel title="Policy flags" subtitle="Worth a second look">
                <ul className="space-y-2 px-5 pb-5 pt-1">
                  {Object.entries(FLAG).map(([key, meta]) => {
                    const Icon = meta.icon;
                    const n = d.flags[key] || 0;
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          disabled={!n}
                          onClick={() => {
                            setFlag(key);
                            setPage(1);
                            document.getElementById('expense-claims')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-left transition-colors hover:bg-slate-100 disabled:cursor-default disabled:hover:bg-slate-50 dark:bg-[#0A110D] dark:hover:bg-[#13221B] cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <Icon className="h-3.5 w-3.5 text-amber-600" /> {meta.label}
                          </span>
                          <span className={cn('text-[13px] font-semibold tabular-nums', n ? 'text-amber-800 dark:text-amber-300' : 'text-slate-400')}>{n}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </div>

            {/* Every claim */}
            <section id="expense-claims" className={cn(cardCls, 'scroll-mt-4')}>
              <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-[#1A3125] lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Claims</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {claims.length} of {d.claims.length} shown{d.truncated ? '; the period has more, narrow it to see them all' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input type="search" aria-label="Search claims" placeholder="Name, claim, category" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
                  </div>
                  <Select aria-label="Status" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className={selectCls}>
                    <option value="">All statuses</option>
                    {Object.entries(STATUS_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </Select>
                  <Select aria-label="Flag" value={flag} onChange={(e) => (setFlag(e.target.value), setPage(1))} className={selectCls}>
                    <option value="">Any flag</option>
                    {Object.entries(FLAG).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-[13px]">
                  <caption className="sr-only">Expense claims in the period</caption>
                  <thead className="bg-slate-50/70 text-xs text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 text-left font-semibold">Employee</th>
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Claim</th>
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Spent</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Claimed</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Approved</th>
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Status</th>
                      <th scope="col" className="px-5 py-2.5">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  {shown.length === 0 ? (
                    <tbody>
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                          {d.claims.length ? 'Nothing matches these filters.' : 'No claims in this period.'}
                        </td>
                      </tr>
                    </tbody>
                  ) : (
                    <StaggerList as="tbody" key={`${page}-${q}-${status}-${flag}-${from}-${to}`}>
                      {shown.map((c) => (
                        <StaggerItem as="tr" key={c._id} className="border-t border-slate-100 hover:bg-slate-50/60 dark:border-[#1A3125] dark:hover:bg-[#13221B]/50">
                          <td className="px-5 py-3">
                            <PersonRow person={c.applicant} size="sm" />
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white">{c.categoryId?.name || 'Expense'}</p>
                            <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-400">
                              {c.claimNumber} <PolicyFlags flags={c.policyFlags} className="font-sans" />
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">{formatDay(c.expenseDate)}</td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(c.amount)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">{['approved', 'reimbursed'].includes(c.status) ? pkr(c.approvedAmount ?? c.amount) : '—'}</td>
                          <td className="px-3 py-3">
                            <ExpenseStatusBadge status={c.status} reimbursement={c.reimbursement} />
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button type="button" className={btn.ghost} onClick={() => setOpenId(c._id)} aria-label={`Open ${c.claimNumber}`}>
                              Details <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </StaggerItem>
                      ))}
                    </StaggerList>
                  )}
                </table>
              </div>
              {pages > 1 && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#1A3125]">
                  <span>
                    Page {Math.min(page, pages)} of {pages}
                  </span>
                  <div className="flex gap-2">
                    <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>
                      <ChevronLeft className="h-3.5 w-3.5" /> Previous
                    </button>
                    <button type="button" className={btn.quiet} disabled={page >= pages} onClick={() => setPage((x) => x + 1)}>
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )
      )}

      <ExpenseDetailDrawer expenseId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
