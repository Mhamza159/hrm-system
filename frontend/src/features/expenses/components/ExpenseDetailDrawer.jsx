/**
 * @file ExpenseDetailDrawer.jsx
 * @description One claim in full: amounts and progress, the receipt (loaded through the private
 * endpoint), what it was for, who claimed it, the review trail and the payment. Offers only what the
 * server says the viewer may do: withdraw (own claim in review), review, or pay.
 * `actions(expense)` may still render a custom footer.
 */

import React, { useState } from 'react';
import { toast } from 'sonner';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, CircleDashed, CreditCard, ExternalLink, FileText, Gavel, Undo2, XCircle } from 'lucide-react';
import { useGetExpenseByIdQuery, useCancelExpenseMutation } from '../expensesApi.js';
import { PersonRow } from '../../../components/common/Person.jsx';
import { Dialog, CountUp, btn, inputCls } from '../../../components/common/kit.jsx';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { ExpenseStatusBadge, ClaimJourney, PolicyFlags, useReceipt, isPdf, pkr, formatDay, formatDateTime, PENDING } from './expenseUi.jsx';

const STAGE = {
  submission: 'Submitted',
  manager_recommendation: 'Recommended by manager',
  manager_approval: 'Approved by manager',
  manager_rejection: 'Rejected by manager',
  manager_escalation: 'Forwarded for final approval',
  admin_approval: 'Approved',
  admin_rejection: 'Rejected',
  payroll_queued: 'Added to the next payroll',
  payroll_disbursement: 'Paid with salary',
  payroll_rollback: 'Taken out of payroll',
  reimbursement: 'Paid directly',
  withdrawal: 'Withdrawn by the applicant'
};
const ICON = { approved: CheckCircle2, recommended: CheckCircle2, reimbursed: CheckCircle2, submitted: CheckCircle2, payroll_attached: CircleDashed, escalated: CircleDashed, rejected: XCircle, withdrawn: XCircle };
const COLOR = { rejected: 'text-red-500', withdrawn: 'text-slate-400', escalated: 'text-violet-500', payroll_attached: 'text-cyan-500' };

function Receipt({ claim }) {
  const { url, loading, error } = useReceipt(claim);
  if (!claim.receiptUrl) {
    return <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-[#1A3125]">No receipt attached{claim.categoryId?.requiresReceipt ? '' : '; this category does not require one'}.</p>;
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-[#1A3125]">
      <div className="grid min-h-40 place-items-center bg-slate-50 dark:bg-[#0A110D]">
        {loading ? (
          <div className="h-40 w-full animate-pulse bg-slate-100 dark:bg-[#13221B]" aria-label="Loading receipt" />
        ) : error ? (
          <p className="px-4 py-10 text-xs text-slate-500">The receipt could not be loaded.</p>
        ) : isPdf(claim) ? (
          <iframe src={url} title={`Receipt for ${claim.claimNumber}`} className="h-72 w-full" />
        ) : (
          <img src={url} alt={`Receipt for ${claim.claimNumber}`} className="max-h-80 w-full object-contain" />
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 dark:border-[#1A3125]">
        <span className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <FileText className="h-4 w-4 text-slate-400" /> {isPdf(claim) ? 'PDF receipt' : 'Receipt image'}
        </span>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
            Open full size <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}

function Trail({ claim }) {
  const steps = (claim.approvalHistory || []).map((h, i) => ({ ...h, key: i }));
  const waiting = PENDING.includes(claim.status);
  return (
    <ol>
      {steps.map((s, i) => {
        const Icon = ICON[s.decision] || CheckCircle2;
        const last = i === steps.length - 1 && !waiting;
        return (
          <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className="absolute left-[9px] top-6 h-[calc(100%-1.25rem)] w-px bg-slate-200 dark:bg-[#1A3125]" aria-hidden="true" />}
            <Icon className={cn('mt-0.5 h-[19px] w-[19px] shrink-0', COLOR[s.decision] || 'text-[#00C471]')} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{STAGE[s.stage] || s.stage}</p>
                <time className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatDateTime(s.timestamp)}</time>
              </div>
              {(s.actor?.name || s.stage === 'submission') && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {s.actor?.name || claim.applicant?.employeeName}
                  {s.actor?.role ? `, ${s.actor.role}` : ''}
                </p>
              )}
              {s.comments && s.stage !== 'submission' && <p className="mt-1.5 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{s.comments}</p>}
            </div>
          </li>
        );
      })}
      {waiting && (
        <li className="flex gap-3">
          <span className="mt-0.5 grid h-[19px] w-[19px] shrink-0 place-items-center">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-violet-500 motion-reduce:animate-none" />
          </span>
          <p className="text-[13px] font-medium text-violet-700 dark:text-violet-300">{claim.status === 'pending_admin' ? 'Waiting for final approval' : 'Waiting for the manager’s review'}</p>
        </li>
      )}
    </ol>
  );
}

const TABS = [
  { key: 'receipt', label: 'Receipt' },
  { key: 'trail', label: 'Review trail' },
  { key: 'details', label: 'Details' }
];

export default function ExpenseDetailDrawer({ expenseId, onClose, actions, onReview, onReimburse }) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState('receipt');
  const [withdrawing, setWithdrawing] = useState(false);
  const [why, setWhy] = useState('');
  const { currentData, isError } = useGetExpenseByIdQuery(expenseId, { skip: !expenseId });
  const [cancelExpense, { isLoading: cancelling }] = useCancelExpenseMutation();
  const claim = currentData?.data;
  const perms = claim?.permissions || {};
  const emp = claim?.employeeId || {};

  const close = () => {
    setTab('receipt');
    setWithdrawing(false);
    setWhy('');
    onClose();
  };
  const withdraw = async () => {
    try {
      await cancelExpense({ id: claim._id, reason: why.trim() || undefined }).unwrap();
      toast.success(`${claim.claimNumber} withdrawn`);
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'The claim could not be withdrawn.');
    }
  };

  const custom = claim && actions ? actions(claim) : null;
  const footer =
    claim &&
    (custom ||
      ((perms.canCancel || (onReview && perms.decisions?.length) || (onReimburse && perms.canReimburse)) && (
        <>
          {perms.canCancel && !withdrawing && (
            <button type="button" className={cn(btn.quiet, 'mr-auto text-red-700 dark:text-red-300')} onClick={() => setWithdrawing(true)}>
              <Undo2 className="h-3.5 w-3.5" /> Withdraw claim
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
            <button type="button" className={btn.primary} onClick={() => onReview(claim)}>
              <Gavel className="h-3.5 w-3.5" /> Review claim
            </button>
          )}
          {onReimburse && perms.canReimburse && (
            <button type="button" className={btn.primary} onClick={() => onReimburse(claim)}>
              <CreditCard className="h-3.5 w-3.5" /> {claim.reimbursement?.method === 'payroll' ? 'Pay directly instead' : 'Pay out'}
            </button>
          )}
        </>
      )));

  const paid = claim?.status === 'reimbursed' ? claim.approvedAmount ?? claim.amount : 0;
  return (
    <Dialog
      open={Boolean(expenseId)}
      onClose={close}
      busy={cancelling}
      width="max-w-3xl"
      height="h-[85vh]"
      title={claim ? `${claim.categoryId?.name || 'Expense'} claim` : 'Expense claim'}
      subtitle={
        claim && (
          <span className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{claim.claimNumber}</span>
            <ExpenseStatusBadge status={claim.status} reimbursement={claim.reimbursement} />
            <PolicyFlags flags={claim.policyFlags} />
          </span>
        )
      }
      footer={footer}
    >
      {isError ? (
        <p className="py-10 text-center text-sm text-slate-500">This claim could not be loaded. It may be outside what you can see.</p>
      ) : !claim ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <section className="grid gap-5 md:grid-cols-[1fr_1.2fr] md:items-center">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{claim.status === 'reimbursed' ? 'Paid' : ['approved'].includes(claim.status) ? 'Approved' : 'Claimed'}</p>
              <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                PKR <CountUp value={(['approved', 'reimbursed'].includes(claim.status) ? claim.approvedAmount ?? claim.amount : claim.amount) / 100} format={(v) => v.toLocaleString('en-PK')} />
              </p>
              {claim.approvedAmount != null && claim.approvedAmount < claim.amount && ['approved', 'reimbursed', 'pending_admin'].includes(claim.status) && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  {pkr(claim.amount - claim.approvedAmount)} of the {pkr(claim.amount)} claimed was not approved.
                </p>
              )}
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Spent {formatDay(claim.expenseDate)}, submitted {formatDay(claim.createdAt)}</p>
            </div>
            <ClaimJourney claim={claim} />
          </section>

          {claim.duplicate && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              Same amount, category and day as {claim.duplicate.claimNumber} ({pkr(claim.duplicate.amount)}, {formatDay(claim.duplicate.expenseDate)}, now {claim.duplicate.status}). Check it is not the same expense.
            </p>
          )}

          <p className="whitespace-pre-line rounded-lg bg-slate-50 px-4 py-3 text-[13px] text-slate-800 dark:bg-[#0A110D] dark:text-slate-200">{claim.description}</p>

          <div>
            <div role="tablist" aria-label="Claim details" className="flex gap-5 border-b border-slate-200 dark:border-[#1A3125]">
              {TABS.map((t) => {
                const on = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(t.key)}
                    className={cn('relative pb-2.5 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                  >
                    {t.label}
                    {on && <motion.span layoutId="expense-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#00C471]" />}
                  </button>
                );
              })}
            </div>
            <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: reduce ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} transition={springs.snappy} className="pt-4">
              {tab === 'receipt' && <Receipt claim={claim} />}
              {tab === 'trail' && <Trail claim={claim} />}
              {tab === 'details' && (
                <div className="space-y-5">
                  <PersonRow person={claim.applicant} size="lg" />
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                    {[
                      ['Employee ID', emp.employeeCode],
                      ['Work email', emp.email],
                      ['Category', claim.categoryId ? `${claim.categoryId.name} (${claim.categoryId.code})` : null],
                      ['Category limit', claim.categoryId?.maxLimitPaisa ? `${pkr(claim.categoryId.maxLimitPaisa)} a claim` : 'No per-claim limit'],
                      ['Claimed', pkr(claim.amount)],
                      ['Approved', claim.approvedAmount != null && ['approved', 'reimbursed'].includes(claim.status) ? pkr(claim.approvedAmount) : null],
                      ['Paid', paid ? `${pkr(paid)} ${claim.reimbursement?.method === 'payroll' ? 'with salary' : 'directly'}${claim.reimbursement?.disbursedAt ? ` on ${formatDay(claim.reimbursement.disbursedAt)}` : ''}` : claim.reimbursement?.method === 'payroll' ? 'Waiting for the next payroll' : null],
                      ['Payment reference', claim.reimbursement?.paymentReference],
                      ['Paid by', claim.reimbursement?.disbursedByPerson?.name],
                      ['Withdrawn', claim.cancelledAt ? `${formatDay(claim.cancelledAt)}${claim.cancelReason ? `: ${claim.cancelReason}` : ''}` : null]
                    ]
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <div key={k} className="min-w-0">
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
                          <dd className="mt-0.5 break-words text-[13px] font-medium text-slate-900 dark:text-slate-100">{v}</dd>
                        </div>
                      ))}
                  </dl>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
