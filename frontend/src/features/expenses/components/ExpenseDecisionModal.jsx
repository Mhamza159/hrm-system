/**
 * @file ExpenseDecisionModal.jsx
 * @description Review a claim: check the receipt next to the figures, approve (optionally for less
 * than claimed) or reject with a reason. A manager's approval above their limit forwards the claim
 * for final approval; the button says so before it is pressed.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, ExternalLink, Gavel, XCircle } from 'lucide-react';
import { useDecideExpenseMutation } from '../expensesApi.js';
import { PersonRow } from '../../../components/common/Person.jsx';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { ClaimJourney, PolicyFlags, useReceipt, isPdf, pkr, formatDay, waitingFor } from './expenseUi.jsx';

const BY_STATUS = { pending_manager: ['approve', 'reject'], pending_admin: ['approve', 'reject'] };

function ReceiptPane({ claim }) {
  const { url, loading, error } = useReceipt(claim);
  return (
    <div className="flex h-full min-h-64 flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-[#1A3125] dark:bg-[#0A110D]">
      <div className="grid flex-1 place-items-center">
        {!claim.receiptUrl ? (
          <p className="px-4 text-center text-xs text-slate-500">No receipt attached{claim.categoryId?.requiresReceipt === false ? ' (not required for this category)' : ''}.</p>
        ) : loading ? (
          <div className="h-full min-h-64 w-full animate-pulse bg-slate-100 dark:bg-[#13221B]" />
        ) : error ? (
          <p className="px-4 text-xs text-slate-500">The receipt could not be loaded.</p>
        ) : isPdf(claim) ? (
          <iframe src={url} title="Receipt" className="h-full min-h-64 w-full" />
        ) : (
          <img src={url} alt={`Receipt for ${claim.claimNumber}`} className="max-h-96 w-full object-contain" />
        )}
      </div>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1 border-t border-slate-200 py-2 text-xs font-semibold text-emerald-700 hover:underline dark:border-[#1A3125] dark:text-emerald-300">
          Open full size <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}

export default function ExpenseDecisionModal({ isOpen, onClose, expense = null }) {
  const [decideExpense, { isLoading }] = useDecideExpenseMutation();
  const options = expense?.allowedDecisions || expense?.permissions?.decisions || BY_STATUS[expense?.status] || [];
  const escalates = Boolean(expense?.escalates ?? expense?.permissions?.escalates);
  const [decision, setDecision] = useState('approve');
  const [amountPkr, setAmountPkr] = useState('');
  const [comments, setComments] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!isOpen || !expense) return;
    setDecision(options[0] || 'approve');
    setAmountPkr(String((expense.approvedAmount ?? expense.amount) / 100));
    setComments('');
    setTouched(false);
  }, [isOpen, expense?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!expense) return <Dialog open={false} onClose={onClose} />;

  const approved = Math.round((parseFloat(amountPkr) || 0) * 100);
  const errors = {
    amount: decision === 'approve' && (approved <= 0 ? 'Enter the amount to approve.' : approved > expense.amount ? `At most the ${pkr(expense.amount)} claimed.` : null),
    comments: comments.trim().length < 3 ? (decision === 'reject' ? 'Say why it is rejected.' : 'Add a short note for the record.') : null
  };
  const valid = !errors.amount && !errors.comments && options.length > 0;
  const reduced = decision === 'approve' && approved > 0 && approved < expense.amount;

  const submit = async () => {
    setTouched(true);
    if (!valid) return;
    try {
      const res = await decideExpense({ id: expense._id, decision, comments: comments.trim(), ...(decision === 'approve' ? { approvedAmount: approved } : {}) }).unwrap();
      const status = res?.data?.status;
      toast.success(
        decision === 'reject' ? `${expense.claimNumber} rejected` : status === 'pending_admin' ? `${expense.claimNumber} forwarded for final approval` : `${expense.claimNumber} approved for ${pkr(approved)}`
      );
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Your decision could not be saved. Try again.');
    }
  };

  const approveLabel = escalates ? 'Approve and forward' : reduced ? `Approve ${pkr(approved)}` : 'Approve';
  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Gavel}
      width="max-w-4xl"
      title={`Review ${expense.claimNumber}`}
      subtitle={`${expense.categoryId?.name || 'Expense'}, waiting ${waitingFor(expense.createdAt)}`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={decision === 'reject' ? btn.danger : btn.primary} onClick={submit} disabled={isLoading || options.length === 0}>
            {isLoading ? 'Saving…' : decision === 'reject' ? 'Reject claim' : approveLabel}
          </button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[1fr_1.1fr]">
        <ReceiptPane claim={expense} />

        <div className="space-y-5">
          <section className="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D]">
            <PersonRow person={expense.applicant} />
            <div className="flex items-end justify-between gap-3 border-t border-slate-200 pt-3 dark:border-[#1A3125]">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Claimed</p>
                <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{pkr(expense.amount)}</p>
              </div>
              <p className="text-right text-xs text-slate-500 dark:text-slate-400">
                Spent {formatDay(expense.expenseDate)}
                {expense.categoryId?.maxLimitPaisa ? (
                  <>
                    <br />
                    Limit {pkr(expense.categoryId.maxLimitPaisa)} a claim
                  </>
                ) : null}
              </p>
            </div>
            <p className="text-[13px] text-slate-700 dark:text-slate-300">“{expense.description}”</p>
            <PolicyFlags flags={expense.policyFlags} />
            <ClaimJourney claim={expense} />
          </section>

          {options.length === 0 ? (
            <p className="text-sm text-slate-500">This claim is not waiting on you.</p>
          ) : (
            <>
              <Field label="Decision">
                <Choice
                  name="expense-decision"
                  value={decision}
                  onChange={setDecision}
                  options={options.map((o) =>
                    o === 'approve'
                      ? { value: 'approve', label: escalates ? 'Approve and forward' : 'Approve', description: escalates ? 'Above your limit, so it goes for final approval' : 'Approve it for payment', icon: CheckCircle2 }
                      : { value: 'reject', label: 'Reject', description: 'It will not be paid', icon: XCircle }
                  )}
                />
              </Field>

              {decision === 'approve' && (
                <Field label="Amount to approve" htmlFor="approve-amount" error={touched && errors.amount} hint={reduced ? `${pkr(expense.amount - approved)} of the claim will not be paid. Say why in the note.` : 'Lower it if part of the claim is not covered.'}>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
                    <input id="approve-amount" type="number" inputMode="decimal" min="1" step="0.01" value={amountPkr} onChange={(e) => setAmountPkr(e.target.value)} className={cn(inputCls, 'pl-12 font-semibold tabular-nums')} />
                  </div>
                </Field>
              )}

              <Field label={decision === 'reject' ? 'Reason' : 'Note'} htmlFor="decision-note" error={touched && errors.comments} hint="The employee sees this.">
                <textarea
                  id="decision-note"
                  rows={3}
                  maxLength={500}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  className={textareaCls}
                  placeholder={decision === 'reject' ? 'e.g. Personal expense, not company business' : 'e.g. Receipt checked, fare matches the route'}
                />
              </Field>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
