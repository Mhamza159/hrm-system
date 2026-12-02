/**
 * @file ExpenseApprovalsPage.jsx
 * @description Claims that need a decision or a payment. "Waiting on you" is decided by the server
 * per claim, so the queue matches exactly what the reviewer can act on.
 * - Department Manager: their department's claims waiting for them (the API enforces the scope).
 * - Super Admin / HR: every review stage, approved claims to pay, paid and rejected claims.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, CreditCard, Gavel, Inbox, Paperclip, Search } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { PersonRow } from '../../../components/common/Person.jsx';
import { CountUp, StaggerList, StaggerItem, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { useGetPendingExpenseApprovalsQuery } from '../expensesApi.js';
import ExpenseDecisionModal from '../components/ExpenseDecisionModal.jsx';
import ExpenseReimburseModal from '../components/ExpenseReimburseModal.jsx';
import ExpenseDetailDrawer from '../components/ExpenseDetailDrawer.jsx';
import { ExpenseStatusBadge, PolicyFlags, pkr, formatDay, waitingFor } from '../components/expenseUi.jsx';

const EXEC_TABS = [
  { key: 'mine', label: 'Waiting on you' },
  { key: 'pending_manager', label: 'With managers', status: 'pending_manager' },
  { key: 'pending_admin', label: 'Final approval', status: 'pending_admin' },
  { key: 'approved', label: 'To pay', status: 'approved' },
  { key: 'reimbursed', label: 'Paid', status: 'reimbursed' },
  { key: 'rejected', label: 'Rejected', status: 'rejected' }
];
const sum = (list, get) => list.reduce((s, c) => s + (get(c) || 0), 0);
const ageDays = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);

export default function ExpenseApprovalsPage() {
  const reduce = useReducedMotion();
  const { isSuperAdmin, isHR } = useAuth();
  const { can } = usePermission();
  const isExecutive = isSuperAdmin || isHR;
  const canPay = can('expense.reimburse', 'Expense');

  const [tab, setTab] = useState('mine');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [paying, setPaying] = useState(null);

  // Everything awaiting a decision (a Department Manager always gets their own queue)
  const pendingQ = useGetPendingExpenseApprovalsQuery({ limit: 100 });
  const toPayQ = useGetPendingExpenseApprovalsQuery({ status: 'approved', limit: 100 }, { skip: !isExecutive });
  const current = EXEC_TABS.find((t) => t.key === tab);
  const needsOwn = isExecutive && current?.status && !['approved'].includes(current.status);
  const tabQ = useGetPendingExpenseApprovalsQuery({ status: current?.status, limit: 100 }, { skip: !needsOwn });

  const pending = useMemo(() => pendingQ.data?.data || [], [pendingQ.data]);
  const toPay = useMemo(() => toPayQ.data?.data || [], [toPayQ.data]);
  const mine = pending.filter((c) => c.awaitingYou);

  const list = !isExecutive ? pending : tab === 'mine' ? mine : tab === 'approved' ? toPay : tabQ.data?.data || [];
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) => [c.claimNumber, c.applicant?.employeeName, c.applicant?.employeeCode, c.applicant?.department, c.categoryId?.name, c.description].some((v) => (v || '').toLowerCase().includes(term)));
  }, [list, q]);

  if (pendingQ.isLoading && !pendingQ.data) return <ScreenSkeleton variant="table" />;

  const oldest = mine.reduce((m, c) => Math.max(m, ageDays(c.createdAt)), 0);
  const stats = [
    { label: 'Waiting on you', value: mine.length, sub: `${pkr(sum(mine, (c) => c.amount))} claimed`, accent: mine.length > 0 },
    { label: 'Oldest waiting', value: oldest, unit: oldest === 1 ? 'day' : 'days', sub: mine.length ? 'since it was submitted' : 'nothing waiting', warn: oldest > 7 },
    ...(isExecutive
      ? [
          { label: 'In review', value: pending.length, sub: `${pkr(sum(pending, (c) => c.amount))} across all stages` },
          { label: 'Approved, to pay', value: toPay.length, sub: `${pkr(sum(toPay, (c) => c.approvedAmount ?? c.amount))} owed to employees` }
        ]
      : [{ label: 'In your queue', value: pending.length, sub: 'from your department' }])
  ];
  const tabs = isExecutive ? EXEC_TABS : [{ key: 'mine', label: 'Your department' }];
  const count = (t) => (t.key === 'mine' ? (isExecutive ? mine.length : pending.length) : t.key === 'approved' ? toPay.length : t.key === tab ? list.length : null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expense approvals"
        description={isExecutive ? 'Review claims at every stage and pay the ones that are approved.' : 'Claims from your department that need your decision.'}
        actions={
          <RefreshButton
            onRefresh={() => {
              pendingQ.refetch();
              if (isExecutive) toPayQ.refetch();
              if (needsOwn) tabQ.refetch();
            }}
            isFetching={pendingQ.isFetching || toPayQ.isFetching || tabQ.isFetching}
          />
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden', stats.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {stats.map((s, i) => (
          <StaggerItem as="div" key={s.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{s.label}</dt>
            <dd className={cn('mt-1 text-2xl font-bold tabular-nums', s.accent ? 'text-[#00a35e] dark:text-[#00C471]' : s.warn ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
              <CountUp value={s.value} />
              {s.unit && <span className="ml-1 text-sm font-semibold text-slate-500">{s.unit}</span>}
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Queues" className="-mb-px flex gap-5 overflow-x-auto">
            {tabs.map((t) => {
              const on = tab === t.key;
              const n = count(t);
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
                  {n !== null && (
                    <span className={cn('min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] tabular-nums', t.key === 'mine' && n ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400')}>{n}</span>
                  )}
                  {on && <motion.span layoutId="expense-approvals-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search claims" placeholder="Name, code, claim or category" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {pendingQ.error ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">The queue could not be loaded</p>
            <button type="button" onClick={pendingQ.refetch} className={cn(btn.quiet, 'mt-3')}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Inbox className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{q ? 'No matching claims' : tab === 'mine' ? 'Nothing is waiting on you' : 'No claims here'}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{q ? 'Try another search.' : 'New claims appear here as employees submit them.'}</p>
          </div>
        ) : (
          <StaggerList key={tab} className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((c) => {
              const age = ageDays(c.createdAt);
              const reviewable = c.awaitingYou;
              const payable = c.status === 'approved' && canPay;
              return (
                <StaggerItem key={c._id} className="grid items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B]/60 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,0.7fr)_auto]">
                  <PersonRow person={c.applicant} />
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
                  <div className="lg:text-right">
                    <p className="text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(c.status === 'pending_manager' ? c.amount : c.approvedAmount ?? c.amount)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">spent {formatDay(c.expenseDate)}</p>
                  </div>
                  <div>
                    {['pending_manager', 'pending_admin'].includes(c.status) ? (
                      <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', age > 7 ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300')} title={`Submitted ${formatDay(c.createdAt)}`}>
                        waiting {waitingFor(c.createdAt)}
                      </span>
                    ) : (
                      <ExpenseStatusBadge status={c.status} reimbursement={c.reimbursement} />
                    )}
                    {reviewable && c.escalates && <p className="mt-1 text-[11px] text-slate-500">above your limit</p>}
                  </div>
                  <div className="flex gap-2 lg:justify-end">
                    {reviewable && (
                      <button type="button" className={btn.primary} onClick={() => setReviewing(c)}>
                        <Gavel className="h-3.5 w-3.5" /> Review
                      </button>
                    )}
                    {payable && (
                      <button type="button" className={btn.quiet} onClick={() => setPaying(c)}>
                        <CreditCard className="h-3.5 w-3.5" /> {c.reimbursement?.method === 'payroll' ? 'Pay now' : 'Pay'}
                      </button>
                    )}
                    <button type="button" className={btn.ghost} onClick={() => setOpenId(c._id)} aria-label={`Details of ${c.claimNumber}`}>
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
      </section>

      <ExpenseDetailDrawer
        expenseId={openId}
        onClose={() => setOpenId(null)}
        onReview={(claim) => {
          setOpenId(null);
          setReviewing(claim);
        }}
        onReimburse={(claim) => {
          setOpenId(null);
          setPaying(claim);
        }}
      />
      <ExpenseDecisionModal isOpen={Boolean(reviewing)} onClose={() => setReviewing(null)} expense={reviewing} />
      <ExpenseReimburseModal isOpen={Boolean(paying)} onClose={() => setPaying(null)} expense={paying} />
    </div>
  );
}
