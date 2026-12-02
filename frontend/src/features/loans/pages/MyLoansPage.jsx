/**
 * @file MyLoansPage.jsx
 * @description An employee's own salary advances and loans: what they owe and what comes off the
 * next salary, how much more they can borrow, each running loan with its installment strip,
 * requests still in review, and past borrowing.
 */

import React, { useMemo, useState } from 'react';
import { ChevronRight, HandCoins, Landmark, Plus, Wallet } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { cn } from '../../../lib/utils.js';
import { useGetMyLoansQuery, useGetLoanEligibilityQuery } from '../loansApi.js';
import { LoanApplyModal } from '../components/LoanApplyModal.jsx';
import { LoanScheduleDrawer } from '../components/LoanScheduleDrawer.jsx';
import {
  LoanStatus,
  TypeTag,
  ReviewSteps,
  waitingOn,
  Progress,
  CountUp,
  InstallmentStrip,
  StaggerList,
  StaggerItem,
  groupInstallments,
  PENDING,
  btn,
  cardCls,
  pkr,
  day,
  monthName,
  thisMonth
} from '../components/loanParts.jsx';

const nextDue = (loan) => groupInstallments(loan.schedule).find((i) => !['paid', 'prepaid', 'waived'].includes(i.state));

export function MyLoansPage() {
  const { can } = usePermission();
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState(null);

  const { data: loansRes, isLoading, isFetching, refetch } = useGetMyLoansQuery({ page: 1, limit: 50 });
  const { data: eligibilityRes } = useGetLoanEligibilityQuery(undefined, { skip: !can('loan.create') });
  const loans = loansRes?.data || [];
  const e = eligibilityRes?.data;

  const groups = useMemo(() => {
    const active = loans.filter((l) => ['active', 'approved'].includes(l.status));
    return {
      active,
      review: loans.filter((l) => PENDING.includes(l.status)),
      past: loans.filter((l) => ['closed', 'rejected', 'cancelled'].includes(l.status))
    };
  }, [loans]);

  const owed = groups.active.reduce((s, l) => s + (l.remainingBalance || 0), 0);
  // Everything that comes off the next salary, including any missed installment
  const now = thisMonth();
  const nextMonth = groups.active.map((l) => nextDue(l)?.dueMonth).filter(Boolean).sort()[0];
  const nextTotal = groups.active.reduce((s, l) => {
    const due = groupInstallments(l.schedule).filter((i) => !['paid', 'prepaid', 'waived'].includes(i.state) && i.dueMonth <= (nextMonth < now ? now : nextMonth));
    return s + due.reduce((a, i) => a + i.amount - i.paid, 0);
  }, 0);
  const borrowed = loans.filter((l) => ['active', 'closed'].includes(l.status)).reduce((s, l) => s + (l.amount || 0), 0);
  const repaid = loans.reduce((s, l) => s + (l.totalRepaid || 0), 0);

  if (isLoading && !loansRes) return <ScreenSkeleton variant="table" />;

  const applyButton = (
    <Can I="loan.create" a="Loan">
      <button type="button" onClick={() => setIsApplyOpen(true)} className={btn.primary}>
        <Plus className="h-4 w-4" /> Apply for borrowing
      </button>
    </Can>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="My loans & advances"
        description="What you owe, what comes off your next salary, and every request you have made."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            {applyButton}
          </div>
        }
      />

      {/* Position */}
      <section className={cn(cardCls, 'grid overflow-hidden lg:grid-cols-[1.3fr_1fr]')}>
        <div className="p-6">
          <p className="text-sm text-slate-500 dark:text-slate-400">{owed > 0 ? 'You owe the company' : 'You owe nothing'}</p>
          <p className="mt-1 text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            PKR <CountUp value={owed / 100} format={(v) => v.toLocaleString('en-PK')} />
          </p>
          {owed > 0 && nextMonth ? (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              <b className="tabular-nums text-slate-900 dark:text-white">{pkr(nextTotal)}</b> comes off your {monthName(nextMonth < now ? now : nextMonth, 'long')} salary.
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Nothing will be deducted from your salary for loans.</p>
          )}
          <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-xs dark:border-[#1A3125]">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Borrowed in total</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(borrowed)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Repaid so far</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(repaid)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">In review</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{groups.review.length}</dd>
            </div>
          </dl>
        </div>

        {e && (
          <div className="border-t border-slate-100 bg-slate-50/70 p-6 dark:border-[#1A3125] dark:bg-[#0E1A14] lg:border-l lg:border-t-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">What you can borrow</p>
            {e.blockedReason ? (
              <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">{e.blockedReason}</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {[
                  { icon: Wallet, label: 'Salary advance', max: e.advanceMaxPaisa, open: e.hasActiveAdvance, rule: 'Up to one month’s gross salary, repaid in 1 to 3 months' },
                  { icon: Landmark, label: 'Loan', max: e.loanMaxPaisa, open: e.hasActiveLoan, rule: 'Up to twice your basic salary, repaid in up to 24 months' }
                ].map((o) => (
                  <li key={o.label} className="flex gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-[#111D17] dark:text-slate-300 dark:ring-[#1A3125]">
                      <o.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {o.label}: {o.open ? <span className="font-normal text-slate-500">one already open</span> : <span className="tabular-nums">up to {pkr(o.max)}</span>}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{o.rule}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {loans.length === 0 ? (
        <section className={cn(cardCls, 'px-6 py-14 text-center')}>
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
            <HandCoins className="h-6 w-6" />
          </span>
          <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">You have not borrowed from the company</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Need help before payday? Ask for a salary advance or a loan; it is repaid from your salary in equal monthly deductions.
          </p>
          <div className="mt-5 flex justify-center">{applyButton}</div>
        </section>
      ) : (
        <>
          {groups.active.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Being repaid</h2>
              <StaggerList className="grid gap-3 lg:grid-cols-2">
                {groups.active.map((l) => {
                  const pct = l.amount ? Math.round(((l.totalRepaid || 0) / l.amount) * 100) : 0;
                  const n = nextDue(l);
                  return (
                    <StaggerItem key={l._id} className={cn(cardCls, 'p-5')}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{l.loanId}</span>
                            <TypeTag type={l.type} />
                            <LoanStatus status={l.status} />
                          </div>
                          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" title={l.reason}>
                            {l.reason}
                          </p>
                        </div>
                        <button type="button" className={btn.ghost} onClick={() => setSelectedLoanId(l._id)}>
                          Details <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-4 flex items-end justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">Left to repay</p>
                          <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{pkr(l.remainingBalance)}</p>
                        </div>
                        <p className="text-right text-xs text-slate-500 dark:text-slate-400">
                          of {pkr(l.amount)}
                          <br />
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">{pct}% repaid</span>
                        </p>
                      </div>
                      <Progress value={pct} className="mt-3" label={`${l.loanId} repaid`} />
                      <div className="mt-4">
                        <InstallmentStrip schedule={l.schedule} />
                      </div>
                      <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                        {l.disbursement?.status === 'pending'
                          ? `Approved. Credited with your next salary; deductions start ${monthName(l.effectiveStartMonth, 'long')}.`
                          : n
                            ? `Next: ${pkr(n.amount - n.paid)} in ${monthName(n.dueMonth, 'long')}${n.state === 'overdue' ? ' (overdue)' : ''}`
                            : 'All installments settled.'}
                      </p>
                    </StaggerItem>
                  );
                })}
              </StaggerList>
            </section>
          )}

          {groups.review.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">In review</h2>
              <StaggerList className={cn(cardCls, 'divide-y divide-slate-100 dark:divide-[#1A3125]')}>
                {groups.review.map((l) => (
                  <StaggerItem key={l._id}>
                    <button
                      type="button"
                      onClick={() => setSelectedLoanId(l._id)}
                      aria-label={`Open ${l.loanId}`}
                      className="group grid w-full gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] md:items-center cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          {l.type === 'advance' ? <Wallet className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{pkr(l.amount)}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">{l.loanId}</span>, {pkr(l.monthlyInstallment)} a month for {l.repaymentTenureMonths} month{l.repaymentTenureMonths === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>

                      <ReviewSteps loan={l} />

                      <div className="flex items-center justify-between gap-3 md:justify-end">
                        <div className="md:text-right">
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Waiting on {waitingOn(l)}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Requested {day(l.createdAt)}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  </StaggerItem>
                ))}
              </StaggerList>
              <p className="text-xs text-slate-500 dark:text-slate-400">Open a request to see its review trail, or to withdraw it while it is still in review.</p>
            </section>
          )}

          {groups.past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">History</h2>
              <div className={cn(cardCls, 'overflow-x-auto')}>
                <table className="w-full text-[13px]">
                  <caption className="sr-only">Past loans and advances</caption>
                  <thead className="text-xs text-slate-500 dark:text-slate-400">
                    <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                      <th scope="col" className="px-5 py-2.5 text-left font-semibold">Request</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-semibold">Amount</th>
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Outcome</th>
                      <th scope="col" className="px-3 py-2.5 text-left font-semibold">Requested</th>
                      <th scope="col" className="px-5 py-2.5">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.past.map((l) => (
                      <tr key={l._id} className="border-b border-slate-50 last:border-0 dark:border-[#1A3125]/60">
                        <td className="px-5 py-2.5">
                          <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{l.loanId}</span> <TypeTag type={l.type} />
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(l.amount)}</td>
                        <td className="px-3 py-2.5">
                          <LoanStatus status={l.status} />
                        </td>
                        <td className="px-3 py-2.5 text-xs tabular-nums text-slate-500">{day(l.createdAt)}</td>
                        <td className="px-5 py-2.5 text-right">
                          <button type="button" className={btn.ghost} onClick={() => setSelectedLoanId(l._id)} aria-label={`Open ${l.loanId}`}>
                            Details <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <LoanApplyModal isOpen={isApplyOpen} onClose={() => setIsApplyOpen(false)} />
      <LoanScheduleDrawer loanId={selectedLoanId} onClose={() => setSelectedLoanId(null)} />
    </div>
  );
}

export default MyLoansPage;
