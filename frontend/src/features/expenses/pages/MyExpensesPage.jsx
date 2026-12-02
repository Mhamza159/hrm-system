/**
 * @file MyExpensesPage.jsx
 * @description An employee's own expense claims: what the company owes them, what is in review,
 * how much of each monthly category limit is used, and every claim with its progress.
 * Totals come from the server, so they cover every claim, not just the ones listed.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Paperclip, Plus, Receipt, Search } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { CountUp, StaggerList, StaggerItem, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { useGetMyExpensesQuery, useGetExpenseCategoriesQuery } from '../expensesApi.js';
import ExpenseFormModal from '../components/ExpenseFormModal.jsx';
import ExpenseDetailDrawer from '../components/ExpenseDetailDrawer.jsx';
import { ExpenseStatusBadge, ClaimJourney, PolicyFlags, LimitMeter, pkr, formatDay, PENDING } from '../components/expenseUi.jsx';

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'review', label: 'In review', match: (e) => PENDING.includes(e.status) },
  { key: 'approved', label: 'Approved', match: (e) => e.status === 'approved' },
  { key: 'reimbursed', label: 'Paid', match: (e) => e.status === 'reimbursed' },
  { key: 'stopped', label: 'Rejected or withdrawn', match: (e) => ['rejected', 'cancelled'].includes(e.status) }
];

export default function MyExpensesPage() {
  const reduce = useReducedMotion();
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);

  const { data, isLoading, isFetching, error, refetch } = useGetMyExpensesQuery({ limit: 100 });
  const { data: catData } = useGetExpenseCategoriesQuery();
  const expenses = useMemo(() => data?.data || [], [data]);
  const meta = data?.meta || {};
  const s = meta.summary || {};
  const used = meta.thisMonthByCategory || {};
  const limited = (catData?.data || []).filter((c) => c.isActive && c.monthlyLimitPaisa > 0);

  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter) || FILTERS[0];
    const term = q.trim().toLowerCase();
    return expenses.filter((e) => f.match(e) && (!term || [e.claimNumber, e.description, e.categoryId?.name].some((v) => (v || '').toLowerCase().includes(term))));
  }, [expenses, filter, q]);

  if (isLoading && !data) return <ScreenSkeleton variant="table" />;

  const inReview = (s.pending_manager?.claimed || 0) + (s.pending_admin?.claimed || 0);
  const inReviewCount = (s.pending_manager?.count || 0) + (s.pending_admin?.count || 0);
  const stats = [
    { label: 'Owed to you', value: s.approved?.approved || 0, sub: `${s.approved?.count || 0} approved, waiting to be paid`, accent: true },
    { label: 'In review', value: inReview, sub: `${inReviewCount} claim${inReviewCount === 1 ? '' : 's'}` },
    { label: 'Paid back', value: s.reimbursed?.approved || 0, sub: `${s.reimbursed?.count || 0} claim${s.reimbursed?.count === 1 ? '' : 's'}` },
    { label: 'Not approved', value: s.rejected?.claimed || 0, sub: `${s.rejected?.count || 0} rejected, ${s.cancelled?.count || 0} withdrawn` }
  ];

  const newButton = (
    <Can I="expense.create" a="Expense">
      <button type="button" onClick={() => setIsApplyOpen(true)} className={btn.primary}>
        <Plus className="h-4 w-4" /> New claim
      </button>
    </Can>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="My expenses"
        description="Claim back what you spend on company business and follow each claim until it is paid."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            {newButton}
          </div>
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden lg:grid-cols-4')}>
        {stats.map((st, i) => (
          <StaggerItem as="div" key={st.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{st.label}</dt>
            <dd className={cn('mt-1 text-xl font-bold tracking-tight', st.accent && st.value > 0 ? 'text-[#00a35e] dark:text-[#00C471]' : 'text-slate-900 dark:text-white')}>
              PKR <CountUp value={st.value / 100} format={(v) => v.toLocaleString('en-PK')} />
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{st.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      {limited.length > 0 && (
        <section className={cn(cardCls, 'p-5')}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Your limits this month</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Claims in review, approved or paid count towards each limit.</p>
          <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
            {limited.map((c) => (
              <div key={c._id}>
                <p className="mb-1 text-[13px] font-semibold text-slate-800 dark:text-slate-200">{c.name}</p>
                <LimitMeter used={used[c._id] || 0} limit={c.monthlyLimitPaisa} label="" />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Filter claims" className="-mb-px flex gap-5 overflow-x-auto">
            {FILTERS.map((f) => {
              const on = f.key === filter;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f.key)}
                  className={cn('relative flex shrink-0 items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {f.label}
                  <span className="min-w-[1.25rem] rounded-full bg-slate-100 px-1.5 text-center text-[11px] tabular-nums text-slate-500 dark:bg-white/5 dark:text-slate-400">{expenses.filter(f.match).length}</span>
                  {on && <motion.span layoutId="my-expenses-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search claims" placeholder="Claim, category or description" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {error ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Your claims could not be loaded</p>
            <button type="button" onClick={refetch} className={cn(btn.quiet, 'mt-3')}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
              <Receipt className="h-6 w-6" />
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">{expenses.length ? 'No claims here' : 'You have not claimed any expenses'}</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {expenses.length ? 'Try another tab or search.' : 'Paid for a taxi, a client lunch or a courier on company business? Claim it back with the receipt.'}
            </p>
            {!expenses.length && <div className="mt-5 flex justify-center">{newButton}</div>}
          </div>
        ) : (
          <StaggerList key={filter} className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((c) => (
              <StaggerItem key={c._id}>
                <button
                  type="button"
                  onClick={() => setOpenId(c._id)}
                  aria-label={`Open ${c.claimNumber}`}
                  className="group grid w-full gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B]/60 md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_auto] md:items-center cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-white">{c.categoryId?.name || 'Expense'}</span>
                      <span className="font-mono text-[11px] text-slate-400">{c.claimNumber}</span>
                      {c.receiptUrl && <Paperclip className="h-3 w-3 text-slate-400" aria-label="Receipt attached" />}
                      <PolicyFlags flags={c.policyFlags} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={c.description}>
                      {c.description}
                    </p>
                  </div>
                  <div className="md:text-right">
                    <p className="text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(['approved', 'reimbursed'].includes(c.status) ? c.approvedAmount ?? c.amount : c.amount)}</p>
                    <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {c.approvedAmount != null && c.approvedAmount < c.amount && ['approved', 'reimbursed'].includes(c.status) ? `of ${pkr(c.amount)} claimed` : `spent ${formatDay(c.expenseDate)}`}
                    </p>
                  </div>
                  <div className="hidden md:block">
                    <ClaimJourney claim={c} compact />
                  </div>
                  <div className="flex items-center justify-between gap-3 md:justify-end">
                    <ExpenseStatusBadge status={c.status} reimbursement={c.reimbursement} />
                    <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              </StaggerItem>
            ))}
          </StaggerList>
        )}
        {(meta.total || 0) > expenses.length && <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#1A3125]">Showing your latest {expenses.length} of {meta.total} claims.</p>}
      </section>

      <ExpenseFormModal isOpen={isApplyOpen} onClose={() => setIsApplyOpen(false)} usedThisMonth={used} />
      <ExpenseDetailDrawer expenseId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
