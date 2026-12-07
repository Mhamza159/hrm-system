/**
 * @file LoanScheduleDrawer.jsx
 * @description Loan details: where the balance stands, every installment, recorded repayments,
 * the review trail and the borrower. Offers only the actions the server says the viewer may take
 * (withdraw, review, record a prepayment).
 * Kept under its original name; used by My Loans, Loan Approvals and the Company Ledger.
 */

import React, { useState } from 'react';
import { toast } from 'sonner';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CalendarClock, CheckCircle2, CircleDashed, Gavel, Undo2, XCircle } from 'lucide-react';
import { useGetLoanScheduleQuery, useGetLoanByIdQuery, useCancelLoanMutation } from '../loansApi.js';
import { cn } from '../../../lib/utils.js';
import { springs } from '../../../lib/motion.js';
import {
  Dialog,
  LoanStatus,
  TypeTag,
  Avatar,
  Progress,
  CountUp,
  InstallmentStrip,
  groupInstallments,
  INSTALLMENT_STATE,
  REPAYMENT_METHOD,
  DISBURSEMENT,
  PENDING,
  btn,
  inputCls,
  pkr,
  amt,
  day,
  monthName,
  personName
} from './loanParts.jsx';

const TABS = [
  { key: 'schedule', label: 'Schedule' },
  { key: 'repayments', label: 'Repayments' },
  { key: 'trail', label: 'Review trail' },
  { key: 'borrower', label: 'Borrower' }
];

function Facts({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {items
        .filter((i) => i.value !== undefined)
        .map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="mt-0.5 truncate text-[13px] font-medium text-slate-900 dark:text-slate-100" title={typeof value === 'string' ? value : undefined}>
              {value || '—'}
            </dd>
          </div>
        ))}
    </dl>
  );
}

function Trail({ loan }) {
  const rec = loan.recommendation || {};
  const hr = loan.hrReview || {};
  const admin = loan.adminApproval || {};
  const tone = (d) => (['declined', 'rejected'].includes(d) ? 'no' : d ? 'yes' : 'wait');
  const steps = [
    { title: 'Requested', tone: 'yes', who: personName(loan.employeeId), at: loan.createdAt, note: loan.reason },
    ...(rec.decision || loan.status === 'pending_recommendation' ? [{ title: 'Manager recommendation', tone: tone(rec.decision), decision: rec.decision, who: rec.recommendedBy?.name, at: rec.recommendedAt, note: rec.comments }] : []),
    ...(hr.decision || loan.status === 'pending_hr' || (!loan.requiresSuperAdmin && PENDING.includes(loan.status)) ? [{ title: 'HR review', tone: tone(hr.decision), decision: hr.decision, who: hr.reviewedBy?.name, at: hr.reviewedAt, note: hr.comments }] : []),
    { title: 'Final approval', tone: tone(admin.decision), decision: admin.decision, who: admin.approvedBy?.name, at: admin.approvedAt, note: admin.comments },
    ...(loan.status === 'cancelled' ? [{ title: 'Withdrawn by the applicant', tone: 'no', at: loan.cancelledAt, note: loan.cancelReason }] : [])
  ].filter((s) => !(loan.status === 'cancelled' && s.title === 'Final approval' && !s.decision));
  const Icon = { yes: CheckCircle2, no: XCircle, wait: CircleDashed };
  const color = { yes: 'text-[#00C471]', no: 'text-rose-500', wait: 'text-slate-300 dark:text-slate-600' };

  return (
    <ol className="space-y-0">
      {steps.map((s, i) => {
        const I = Icon[s.tone];
        return (
          <li key={s.title} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && <span className="absolute left-[9px] top-6 h-[calc(100%-1.25rem)] w-px bg-slate-200 dark:bg-[#1A3125]" aria-hidden="true" />}
            <I className={cn('mt-0.5 h-[19px] w-[19px] shrink-0', color[s.tone])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{s.title}</p>
                <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{s.at ? day(s.at) : 'Waiting'}</span>
              </div>
              {(s.who || s.decision) && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {s.decision && <span className="capitalize">{s.decision}</span>}
                  {s.decision && s.who && ' by '}
                  {s.who && <span className="font-medium text-slate-700 dark:text-slate-300">{s.who}</span>}
                </p>
              )}
              {s.note && <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{s.note}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function LoanScheduleDrawer({ loanId, onClose, onPrepayClick, onReview }) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState('schedule');
  const [withdrawing, setWithdrawing] = useState(false);
  const [why, setWhy] = useState('');
  const { currentData: loanRes, isFetching: loadingLoan, isError } = useGetLoanByIdQuery(loanId, { skip: !loanId });
  const { currentData: scheduleRes } = useGetLoanScheduleQuery(loanId, { skip: !loanId });
  const [cancelLoan, { isLoading: cancelling }] = useCancelLoanMutation();

  const loan = loanRes?.data;
  const schedule = scheduleRes?.data || loan?.schedule || [];
  const items = groupInstallments(schedule);
  const repayments = [...(loan?.repayments || [])].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
  const emp = loan?.employeeId || {};
  const name = personName(emp);
  const pct = loan?.amount ? Math.min(100, Math.round(((loan.totalRepaid || 0) / loan.amount) * 100)) : 0;
  const next = items.find((i) => !['paid', 'prepaid', 'waived'].includes(i.state));
  const perms = loan?.permissions || {};
  const awaitingPayout = loan?.disbursement?.status === 'pending';

  const close = () => {
    setTab('schedule');
    setWithdrawing(false);
    setWhy('');
    onClose();
  };

  const withdraw = async () => {
    try {
      await cancelLoan({ id: loan._id, reason: why.trim() || undefined }).unwrap();
      toast.success(`${loan.loanId} withdrawn`);
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'The request could not be withdrawn.');
    }
  };

  const footer = loan && (perms.canCancel || (onReview && perms.decisions?.length) || (onPrepayClick && perms.canPrepay)) && (
    <>
      {perms.canCancel && !withdrawing && (
        <button type="button" className={cn(btn.quiet, 'mr-auto text-rose-700 dark:text-rose-300')} onClick={() => setWithdrawing(true)}>
          <Undo2 className="h-3.5 w-3.5" /> Withdraw request
        </button>
      )}
      {withdrawing && (
        <div className="mr-auto flex w-full flex-col gap-2 sm:flex-row sm:items-center">
          <input aria-label="Reason for withdrawing (optional)" className={cn(inputCls, 'h-9 sm:flex-1')} placeholder="Why are you withdrawing it? (optional)" value={why} maxLength={300} onChange={(e) => setWhy(e.target.value)} />
          <div className="flex gap-2">
            <button type="button" className={btn.quiet} onClick={() => setWithdrawing(false)}>
              Keep it
            </button>
            <button type="button" className={btn.danger} onClick={withdraw} disabled={cancelling}>
              {cancelling ? 'Withdrawing…' : 'Withdraw'}
            </button>
          </div>
        </div>
      )}
      {onReview && perms.decisions?.length > 0 && (
        <button type="button" className={btn.primary} onClick={() => onReview(loan)}>
          <Gavel className="h-3.5 w-3.5" /> Review request
        </button>
      )}
      {onPrepayClick && perms.canPrepay && (
        <button
          type="button"
          className={btn.primary}
          onClick={() => {
            close();
            onPrepayClick(loan);
          }}
        >
          Record repayment <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </>
  );

  return (
    <Dialog
      open={Boolean(loanId)}
      onClose={close}
      busy={cancelling}
      width="max-w-3xl"
      height="h-[85vh]"
      title={loan ? name : 'Loan details'}
      subtitle={
        loan && (
          <span className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{loan.loanId}</span>
            <TypeTag type={loan.type} />
            <LoanStatus status={loan.status} />
            {[emp.designationId?.title, emp.departmentId?.name].filter(Boolean).length > 0 && <span>{[emp.designationId?.title, emp.departmentId?.name].filter(Boolean).join(', ')}</span>}
          </span>
        )
      }
      footer={footer}
    >
      {isError ? (
        <p className="py-10 text-center text-sm text-slate-500">This loan could not be loaded. You may not have access to it.</p>
      ) : !loan ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />
          ))}
        </div>
      ) : (
        <div className={cn('space-y-6', loadingLoan && 'opacity-80')}>
          {/* Balance */}
          <section className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-end">
            <div className="flex items-center gap-3">
              <Avatar name={name} src={emp.avatar} size="lg" />
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{loan.status === 'closed' ? 'Fully repaid' : PENDING.includes(loan.status) ? 'Requested' : 'Still owed'}</p>
                <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  PKR <CountUp value={PENDING.includes(loan.status) ? loan.amount / 100 : loan.remainingBalance / 100} format={(v) => v.toLocaleString('en-PK')} />
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-3 text-xs sm:justify-self-end">
              {[
                ['Principal', pkr(loan.amount)],
                ['Repaid', pkr(loan.totalRepaid)],
                ['Monthly', pkr(loan.monthlyInstallment)]
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#0A110D]">
                  <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                {items.filter((i) => ['paid', 'prepaid', 'waived'].includes(i.state)).length} of {items.length || loan.repaymentTenureMonths} installments settled
              </span>
              <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{pct}% repaid</span>
            </div>
            <Progress value={pct} label="Repaid" />
            <InstallmentStrip schedule={schedule} showLegend />
            {awaitingPayout ? (
              <p className="flex items-center gap-1.5 text-xs text-violet-700 dark:text-violet-300">
                <CalendarClock className="h-3.5 w-3.5" /> Approved. The amount is credited with the next salary; deductions start {monthName(loan.effectiveStartMonth, 'long')}.
              </p>
            ) : (
              next &&
              loan.status === 'active' && (
                <p className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <CalendarClock className="h-3.5 w-3.5" /> Next deduction {pkr(next.amount - next.paid)} with the {monthName(next.dueMonth, 'long')} payroll
                  {next.state === 'overdue' ? ', overdue and recovered with the next open payroll' : ''}.
                </p>
              )
            )}
          </section>

          {/* Tabs */}
          <div>
            <div role="tablist" aria-label="Loan details" className="flex gap-5 overflow-x-auto border-b border-slate-200 dark:border-[#1A3125]">
              {TABS.map((t) => {
                const on = tab === t.key;
                const count = t.key === 'repayments' ? repayments.length : t.key === 'schedule' ? items.length : null;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(t.key)}
                    className={cn('relative shrink-0 pb-2.5 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                  >
                    {t.label}
                    {count ? <span className="ml-1.5 text-xs font-normal tabular-nums text-slate-400">{count}</span> : null}
                    {on && <motion.span layoutId="loan-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#00C471]" />}
                  </button>
                );
              })}
            </div>

            <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: reduce ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} transition={springs.snappy} className="pt-4">
              {tab === 'schedule' &&
                (items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">No installments.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <caption className="sr-only">Installment schedule</caption>
                      <thead className="text-xs text-slate-500 dark:text-slate-400">
                        <tr className="border-b border-slate-100 dark:border-[#1A3125]">
                          <th scope="col" className="py-2 pr-3 text-left font-semibold">#</th>
                          <th scope="col" className="py-2 pr-3 text-left font-semibold">Payroll month</th>
                          <th scope="col" className="py-2 pr-3 text-right font-semibold">Amount</th>
                          <th scope="col" className="py-2 pr-3 text-left font-semibold">Status</th>
                          <th scope="col" className="py-2 text-right font-semibold">Settled on</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((i) => (
                          <tr key={i.installmentNumber} className="border-b border-slate-50 last:border-0 dark:border-[#1A3125]/60">
                            <td className="py-2 pr-3 tabular-nums text-slate-400">{i.installmentNumber}</td>
                            <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">{monthName(i.dueMonth, 'long')}</td>
                            <td className="py-2 pr-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                              {pkr(i.amount)}
                              {i.state === 'partial' && <span className="block text-[11px] font-normal text-slate-500">{pkr(i.paid)} recovered</span>}
                            </td>
                            <td className="py-2 pr-3">
                              <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', INSTALLMENT_STATE[i.state].text)}>
                                <span className={cn('h-2 w-2 rounded-sm', INSTALLMENT_STATE[i.state].seg)} /> {INSTALLMENT_STATE[i.state].label}
                              </span>
                            </td>
                            <td className="py-2 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{i.paidAt ? day(i.paidAt) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

              {tab === 'repayments' &&
                (repayments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">Nothing repaid yet. Deductions appear here once a payroll is paid.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                    {repayments.map((r, i) => (
                      <li key={r._id || i} className="flex items-center justify-between gap-4 py-2.5">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-slate-900 dark:text-white">{REPAYMENT_METHOD[r.paymentMethod] || r.paymentMethod}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {day(r.paidAt)}
                            {r.reference ? `, ref ${r.reference}` : ''}
                            {r.recordedBy?.name ? `, recorded by ${r.recordedBy.name}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">+ {amt(r.amount)}</span>
                      </li>
                    ))}
                  </ul>
                ))}

              {tab === 'trail' && <Trail loan={loan} />}

              {tab === 'borrower' && (
                <Facts
                  items={[
                    { label: 'Employee ID', value: emp.employeeCode },
                    { label: 'Department', value: emp.departmentId?.name },
                    { label: 'Designation', value: emp.designationId?.title },
                    { label: 'Reporting manager', value: emp.managerId?.name },
                    { label: 'Work email', value: emp.email || emp.userId?.email },
                    { label: 'Phone', value: emp.phone },
                    { label: 'Employment', value: [emp.employmentType, emp.status].filter(Boolean).join(', ') },
                    { label: 'Joined', value: emp.joiningDate ? day(emp.joiningDate) : null },
                    { label: 'Salary bank', value: emp.bankDetails?.bankName },
                    { label: 'Paid out', value: loan.adminApproval?.decision === 'approved' ? `${DISBURSEMENT[loan.adminApproval.disbursementMethod] || '—'}${loan.disbursement?.disbursedAt ? ` on ${day(loan.disbursement.disbursedAt)}` : awaitingPayout ? ', pending' : ''}${loan.disbursement?.reference ? ` (${loan.disbursement.reference})` : ''}` : null },
                    { label: 'Deductions', value: `${monthName(loan.effectiveStartMonth, 'long')}, ${loan.repaymentTenureMonths} month${loan.repaymentTenureMonths === 1 ? '' : 's'}` }
                  ]}
                />
              )}
            </motion.div>
          </div>
        </div>
      )}
    </Dialog>
  );
}

export default LoanScheduleDrawer;
