/**
 * @file LoanDecisionModal.jsx
 * @description Review a loan request at the reviewer's stage: manager recommends or declines, HR
 * forwards or rejects, final approval approves (and says how the money goes out) or rejects.
 * The choices offered are the ones the server allows this reviewer for this loan.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Banknote, CheckCircle2, Gavel, Landmark, Send, Wallet, XCircle } from 'lucide-react';
import { useDecideLoanMutation } from '../loansApi.js';
import { cn } from '../../../lib/utils.js';
import { Dialog, Field, Choice, Avatar, TypeTag, ReviewPath, btn, inputCls, textareaCls, pkr, monthName, addMonths, personName } from './loanParts.jsx';

const DECISIONS = {
  recommend: { label: 'Recommend', description: 'Send to HR with your support', icon: CheckCircle2, done: 'Recommended to HR' },
  forward: { label: 'Forward', description: 'Verified, send for final approval', icon: Send, done: 'Forwarded for final approval' },
  approve: { label: 'Approve', description: 'Approve and pay it out', icon: CheckCircle2, done: 'Approved' },
  decline: { label: 'Decline', description: 'Stop the request here', icon: XCircle, done: 'Declined', negative: true },
  reject: { label: 'Reject', description: 'Stop the request here', icon: XCircle, done: 'Rejected', negative: true }
};
// Older list payloads carry no allowed decisions; fall back to the stage
const BY_STAGE = { pending_recommendation: ['recommend', 'decline'], pending_hr: ['forward', 'reject'], pending_admin: ['approve', 'reject'] };

export function LoanDecisionModal({ isOpen, onClose, loan }) {
  const [decideLoan, { isLoading: isSubmitting }] = useDecideLoanMutation();
  const options = loan?.allowedDecisions || loan?.permissions?.decisions || BY_STAGE[loan?.status] || [];
  const [decision, setDecision] = useState(options[0]);
  const [comments, setComments] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDecision(options[0]);
    setComments('');
    setMethod('bank_transfer');
    setReference('');
  }, [isOpen, loan?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loan) return <Dialog open={false} onClose={onClose} />;
  const d = DECISIONS[decision] || DECISIONS.reject;
  const emp = loan.employeeId || {};
  const ok = comments.trim().length >= 3 && Boolean(decision);

  const submit = async () => {
    try {
      await decideLoan({
        id: loan._id,
        decision,
        comments: comments.trim(),
        ...(decision === 'approve' ? { disbursementMethod: method, disbursementReference: reference.trim() || undefined } : {})
      }).unwrap();
      toast.success(`${loan.loanId}: ${d.done.toLowerCase()}`);
      onClose?.();
    } catch (err) {
      toast.error(err?.data?.message || 'Your decision could not be saved. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      icon={Gavel}
      width="max-w-xl"
      title={`Review ${loan.loanId}`}
      subtitle={<ReviewPath loan={loan} />}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="button" className={d.negative ? btn.danger : btn.primary} onClick={submit} disabled={!ok || isSubmitting}>
            {isSubmitting ? 'Saving…' : decision === 'approve' ? `Approve ${pkr(loan.amount)}` : d.label}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D]">
          <div className="flex items-center gap-3">
            <Avatar name={personName(emp)} src={emp.avatar} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{personName(emp)}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[emp.employeeCode, emp.designationId?.title, emp.departmentId?.name].filter(Boolean).join(', ')}</p>
            </div>
            <TypeTag type={loan.type} />
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
              <dd className="mt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">{pkr(loan.amount)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Monthly</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-white">{pkr(loan.monthlyInstallment)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Repaid</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {monthName(loan.effectiveStartMonth)} – {monthName(addMonths(loan.effectiveStartMonth, loan.repaymentTenureMonths - 1))}
              </dd>
            </div>
          </dl>
          {loan.reason && <p className="mt-3 border-t border-slate-200 pt-3 text-xs text-slate-700 dark:border-[#1A3125] dark:text-slate-300">“{loan.reason}”</p>}
          {loan.recommendation?.comments && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Manager{loan.recommendation.recommendedBy?.name ? ` (${loan.recommendation.recommendedBy.name})` : ''}: {loan.recommendation.comments}
            </p>
          )}
          {loan.hrReview?.comments && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              HR{loan.hrReview.reviewedBy?.name ? ` (${loan.hrReview.reviewedBy.name})` : ''}: {loan.hrReview.comments}
            </p>
          )}
        </section>

        {options.length === 0 ? (
          <p className="text-sm text-slate-500">This request is not waiting on you.</p>
        ) : (
          <>
            <Field label="Your decision">
              <Choice name="loan-decision" value={decision} onChange={setDecision} options={options.map((o) => ({ value: o, ...DECISIONS[o] }))} />
            </Field>

            {decision === 'approve' && (
              <>
                <Field label="How is the money paid out?">
                  <Choice
                    name="loan-disbursement"
                    value={method}
                    onChange={setMethod}
                    columns={3}
                    options={[
                      { value: 'bank_transfer', label: 'Bank transfer', icon: Landmark },
                      { value: 'cash', label: 'Cash', icon: Banknote },
                      { value: 'payroll_addition', label: 'With next salary', icon: Wallet }
                    ]}
                  />
                </Field>
                {method === 'payroll_addition' ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">The amount is added, untaxed, to the next payslip. Deductions start the month after.</p>
                ) : (
                  <Field label={method === 'cash' ? 'Voucher number' : 'Transfer reference'} htmlFor="loan-ref" optional>
                    <input id="loan-ref" className={inputCls} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder={method === 'cash' ? 'e.g. PCV-0193' : 'e.g. IBFT-2026-12-0041'} />
                  </Field>
                )}
              </>
            )}

            <Field label={d.negative ? 'Reason' : 'Note for the record'} htmlFor="loan-comments" hint="Shown to the employee and kept in the review trail.">
              <textarea
                id="loan-comments"
                rows={3}
                maxLength={500}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                className={cn(textareaCls)}
                placeholder={d.negative ? 'e.g. Exceeds what the policy allows this year' : 'e.g. Salary and attendance verified'}
              />
            </Field>
          </>
        )}
      </div>
    </Dialog>
  );
}

export default LoanDecisionModal;
