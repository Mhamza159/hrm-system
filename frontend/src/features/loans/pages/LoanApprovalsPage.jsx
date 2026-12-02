/**
 * @file LoanApprovalsPage.jsx
 * @description The review queue for managers, HR and final approvers. "Waiting on you" is decided by
 * the server per loan, so the queue matches exactly what the reviewer can act on.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Gavel, Search, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { cn } from '../../../lib/utils.js';
import { springs } from '../../../lib/motion.js';
import { useGetLoansQuery } from '../loansApi.js';
import { LoanDecisionModal } from '../components/LoanDecisionModal.jsx';
import { LoanScheduleDrawer } from '../components/LoanScheduleDrawer.jsx';
import {
  Avatar,
  LoanStatus,
  TypeTag,
  ReviewPath,
  Progress,
  CountUp,
  StaggerList,
  StaggerItem,
  PENDING,
  btn,
  cardCls,
  inputCls,
  pkr,
  compact,
  day,
  personName
} from '../components/loanParts.jsx';

const TABS = [
  { key: 'mine', label: 'Waiting on you', test: (l) => l.awaitingYou },
  { key: 'review', label: 'All in review', test: (l) => PENDING.includes(l.status) },
  { key: 'active', label: 'Repaying', test: (l) => ['approved', 'active'].includes(l.status) },
  { key: 'closed', label: 'Repaid', test: (l) => l.status === 'closed' },
  { key: 'stopped', label: 'Declined or withdrawn', test: (l) => ['rejected', 'cancelled'].includes(l.status) }
];

const sum = (list, k) => list.reduce((s, l) => s + (l[k] || 0), 0);

export function LoanApprovalsPage() {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState('mine');
  const [q, setQ] = useState('');
  const [reviewing, setReviewing] = useState(null);
  const [detailId, setDetailId] = useState(null);

  const { data, isLoading, isFetching, refetch } = useGetLoansQuery({ page: 1, limit: 100 });
  const loans = useMemo(() => data?.data || [], [data]);

  const byTab = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, loans.filter(t.test)])), [loans]);
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = byTab[tab] || [];
    if (!term) return list;
    return list.filter((l) =>
      [l.loanId, personName(l.employeeId), l.employeeId?.employeeCode, l.employeeId?.departmentId?.name, l.reason].some((v) => (v || '').toLowerCase().includes(term))
    );
  }, [byTab, tab, q]);

  if (isLoading && !data) return <ScreenSkeleton variant="table" />;

  const stats = [
    { label: 'Waiting on you', value: byTab.mine.length, sub: `${pkr(sum(byTab.mine, 'amount'))} requested`, accent: byTab.mine.length > 0 },
    { label: 'In review', value: byTab.review.length, sub: `${pkr(sum(byTab.review, 'amount'))} across all stages` },
    { label: 'Being repaid', value: byTab.active.length, sub: `${pkr(sum(byTab.active, 'remainingBalance'))} still owed` },
    { label: 'Repaid in full', value: byTab.closed.length, sub: `${pkr(sum(byTab.closed, 'amount'))} lent and recovered` }
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Loan approvals" description="Requests that need a decision, and everything already decided in your scope." actions={<RefreshButton onRefresh={refetch} isFetching={isFetching} />} />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden lg:grid-cols-4')}>
        {stats.map((s, i) => (
          <StaggerItem as="div" key={s.label} className={cn('px-5 py-4', i > 0 && 'border-l border-slate-100 dark:border-[#1A3125]', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{s.label}</dt>
            <dd className={cn('mt-1 text-2xl font-bold tabular-nums', s.accent ? 'text-[#00a35e] dark:text-[#00C471]' : 'text-slate-900 dark:text-white')}>
              <CountUp value={s.value} />
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Queue" className="-mb-px flex gap-5 overflow-x-auto">
            {TABS.map((t) => {
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.key)}
                  className={cn('relative flex shrink-0 items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {t.label}
                  <span
                    className={cn(
                      'min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] tabular-nums',
                      on && t.key === 'mine' && byTab.mine.length ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400'
                    )}
                  >
                    {byTab[t.key].length}
                  </span>
                  {on && <motion.span layoutId="approvals-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search requests" placeholder="Name, code, department or loan ID" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{tab === 'mine' && !q ? 'Nothing is waiting on you' : 'No requests here'}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tab === 'mine' && !q ? 'New requests that need your decision will appear here.' : 'Try another tab or search.'}</p>
          </div>
        ) : (
          <StaggerList key={tab} className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((l) => {
              const emp = l.employeeId || {};
              const name = personName(emp);
              const pct = l.amount ? Math.round(((l.totalRepaid || 0) / l.amount) * 100) : 0;
              const repaying = ['approved', 'active', 'closed'].includes(l.status);
              return (
                <StaggerItem key={l._id} className="grid items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B]/60 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_auto]">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={name} src={emp.avatar} />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{name}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[emp.employeeCode, emp.departmentId?.name].filter(Boolean).join(', ') || '—'}</p>
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{l.loanId}</span>
                      <TypeTag type={l.type} />
                      {l.requiresSuperAdmin && PENDING.includes(l.status) && (
                        <span className="rounded-md bg-violet-50 px-1.5 py-px text-[11px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Super Admin decides</span>
                      )}
                    </div>
                    {PENDING.includes(l.status) ? <ReviewPath loan={l} /> : <LoanStatus status={l.status} />}
                  </div>

                  <div className="lg:text-right">
                    <p className="text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(l.amount)}</p>
                    <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {compact(l.monthlyInstallment)} × {l.repaymentTenureMonths} mo
                    </p>
                  </div>

                  <div className="min-w-0">
                    {repaying ? (
                      <>
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-500 dark:text-slate-400">{pkr(l.remainingBalance)} left</span>
                          <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{pct}%</span>
                        </div>
                        <Progress value={pct} className="mt-1.5" label={`${l.loanId} repaid`} />
                      </>
                    ) : (
                      <>
                        <p className="text-xs tabular-nums text-slate-700 dark:text-slate-300">Requested {day(l.createdAt)}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={l.reason}>
                          {l.reason}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="flex gap-2 lg:justify-end">
                    {l.awaitingYou ? (
                      <button type="button" className={btn.primary} onClick={() => setReviewing(l)}>
                        <Gavel className="h-3.5 w-3.5" /> Review
                      </button>
                    ) : null}
                    <button type="button" className={btn.ghost} onClick={() => setDetailId(l._id)} aria-label={`Details of ${l.loanId}`}>
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
        {(data?.meta?.total || 0) > loans.length && (
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#1A3125]">Showing the latest {loans.length} of {data.meta.total} requests. Use the Company Ledger for the full history.</p>
        )}
      </section>

      <LoanDecisionModal isOpen={Boolean(reviewing)} loan={reviewing} onClose={() => setReviewing(null)} />
      <LoanScheduleDrawer
        loanId={detailId}
        onClose={() => setDetailId(null)}
        onReview={(loan) => {
          setDetailId(null);
          setReviewing(loan);
        }}
      />
    </div>
  );
}

export default LoanApprovalsPage;
