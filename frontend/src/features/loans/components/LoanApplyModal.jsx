/**
 * @file LoanApplyModal.jsx
 * @description Apply for a salary advance or a loan: live limit, monthly deduction, share of salary,
 * when it is paid off, and a month-by-month preview. Amounts are typed in PKR and sent in paisa.
 * The form keeps a draft while it is open and restores it next time.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, CalendarClock, HandCoins, Landmark, Wallet } from 'lucide-react';
import { useApplyLoanMutation, useGetLoanEligibilityQuery } from '../loansApi.js';
import { loadFormDraft, clearFormDraft, saveFormDraft } from '../../../lib/draftStorage.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { cn } from '../../../lib/utils.js';
import { Dialog, Field, Choice, InstallmentStrip, btn, inputCls, textareaCls, pkr, amt, monthName, addMonths, thisMonth } from './loanParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const DRAFT = 'loan_apply_modal';
const TENURES = { advance: [1, 2, 3], loan: Array.from({ length: 24 }, (_, i) => i + 1) };

export function LoanApplyModal({ isOpen, onClose }) {
  const { user } = useAuth();
  const uid = user?.id || user?._id;
  const { data: eligibilityRes, isLoading: loadingLimits } = useGetLoanEligibilityQuery(undefined, { skip: !isOpen });
  const e = eligibilityRes?.data;
  const [applyLoan, { isLoading: isSubmitting }] = useApplyLoanMutation();

  const firstMonth = e?.firstDeductionMonth || addMonths(thisMonth(), 1);
  const lastMonth = addMonths(firstMonth, 6);
  const [form, setForm] = useState({ type: 'advance', amountPkr: '', tenure: 1, effectiveStartMonth: '', reason: '' });
  const [touched, setTouched] = useState(false);

  // Restore a saved draft when opened
  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const draft = loadFormDraft(DRAFT, uid)?.data;
    if (draft) {
      setForm((f) => ({ ...f, ...draft, tenure: Number(draft.tenure) || f.tenure }));
      toast.info('Your unsent application was restored.', { duration: 3000 });
    } else {
      setForm({ type: 'advance', amountPkr: '', tenure: 1, effectiveStartMonth: '', reason: '' });
    }
  }, [isOpen, uid]);

  // Keep the draft while typing
  useEffect(() => {
    if (isOpen && (form.amountPkr || form.reason)) saveFormDraft(DRAFT, form, uid);
  }, [isOpen, form, uid]);

  const start = form.effectiveStartMonth && form.effectiveStartMonth >= firstMonth && form.effectiveStartMonth <= lastMonth ? form.effectiveStartMonth : firstMonth;
  const limitPaisa = form.type === 'advance' ? e?.advanceMaxPaisa || 0 : e?.loanMaxPaisa || 0;
  const amountPaisa = Math.round((parseFloat(form.amountPkr) || 0) * 100);
  const sameTypeOpen = form.type === 'advance' ? e?.hasActiveAdvance : e?.hasActiveLoan;
  const blocked = e?.blockedReason || (sameTypeOpen ? `You already have an open ${form.type === 'advance' ? 'salary advance' : 'loan'}. One of each can run at a time.` : null);

  const installment = form.tenure > 0 ? Math.floor(amountPaisa / form.tenure) : 0;
  const share = e?.grossSalary ? Math.round((installment / e.grossSalary) * 100) : null;
  const preview = useMemo(
    () =>
      amountPaisa > 0
        ? Array.from({ length: form.tenure }, (_, i) => ({ installmentNumber: i + 1, dueMonth: addMonths(start, i), amount: i === 0 ? amountPaisa - installment * (form.tenure - 1) : installment, status: 'pending' }))
        : [],
    [amountPaisa, form.tenure, start, installment]
  );

  const errors = {
    amount: amountPaisa <= 0 ? 'Enter the amount you need.' : amountPaisa > limitPaisa ? `Your limit for this is ${pkr(limitPaisa)}.` : null,
    reason: form.reason.trim().length < 5 ? 'Say briefly what it is for (at least 5 characters).' : null
  };
  const valid = !blocked && !errors.amount && !errors.reason;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const close = () => onClose?.();
  const submit = async (ev) => {
    ev.preventDefault();
    setTouched(true);
    if (!valid) return;
    try {
      await applyLoan({ type: form.type, amount: amountPaisa, repaymentTenureMonths: Number(form.tenure), effectiveStartMonth: start, reason: form.reason.trim() }).unwrap();
      clearFormDraft(DRAFT, uid);
      toast.success(form.type === 'advance' ? 'Salary advance requested' : 'Loan requested', { description: 'You will be notified at each step of the review.' });
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'Your request could not be sent. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={close}
      busy={isSubmitting}
      icon={HandCoins}
      width="max-w-2xl"
      title="Apply for borrowing"
      subtitle="Repaid from your salary in equal monthly deductions. No interest is charged."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={close} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="submit" form="loan-apply-form" className={btn.primary} disabled={isSubmitting || loadingLimits || Boolean(blocked)}>
            {isSubmitting ? 'Sending…' : 'Send request'}
          </button>
        </>
      }
    >
      <form id="loan-apply-form" onSubmit={submit} className="grid gap-6 md:grid-cols-[1fr_15rem]" noValidate>
        <div className="space-y-5">
          {blocked && (
            <p className="flex gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {blocked}
            </p>
          )}

          <Field label="What do you need?">
            <Choice
              name="loan-type"
              value={form.type}
              onChange={(v) => setForm((f) => ({ ...f, type: v, tenure: v === 'advance' ? Math.min(f.tenure, 3) : f.tenure }))}
              options={[
                { value: 'advance', label: 'Salary advance', description: `Up to ${pkr(e?.advanceMaxPaisa)}, repaid in 1 to 3 months`, icon: Wallet },
                { value: 'loan', label: 'Loan', description: `Up to ${pkr(e?.loanMaxPaisa)}, repaid in up to 24 months`, icon: Landmark }
              ]}
            />
          </Field>

          <Field label="Amount" htmlFor="loan-amount" error={touched && errors.amount} hint={limitPaisa ? `You can borrow up to ${pkr(limitPaisa)}.` : undefined}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input
                id="loan-amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="100"
                value={form.amountPkr}
                onChange={(ev) => set('amountPkr')(ev.target.value)}
                placeholder="50,000"
                className={cn(inputCls, 'pl-12 text-base font-semibold tabular-nums')}
                aria-invalid={touched && Boolean(errors.amount)}
              />
            </div>
            {limitPaisa > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[25, 50, 100].map((p) => (
                  <button key={p} type="button" className={btn.ghost} onClick={() => set('amountPkr')(String(Math.floor((limitPaisa * p) / 100 / 100)))}>
                    {p === 100 ? 'Full limit' : `${p}%`}
                  </button>
                ))}
              </div>
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Repay over" htmlFor="loan-tenure">
              <Select id="loan-tenure" value={form.tenure} onChange={(ev) => set('tenure')(Number(ev.target.value))} className={cn(inputCls, 'cursor-pointer')}>
                {TENURES[form.type].map((m) => (
                  <option key={m} value={m}>
                    {m} month{m === 1 ? '' : 's'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="First deduction" htmlFor="loan-start" hint={`Earliest ${monthName(firstMonth)}`}>
              <input id="loan-start" type="month" min={firstMonth} max={lastMonth} value={start} onChange={(ev) => set('effectiveStartMonth')(ev.target.value)} className={inputCls} />
            </Field>
          </div>

          <Field label="What is it for?" htmlFor="loan-reason" error={touched && errors.reason} hint={`${form.reason.length}/500. Reviewers see this.`}>
            <textarea id="loan-reason" rows={3} maxLength={500} value={form.reason} onChange={(ev) => set('reason')(ev.target.value)} placeholder="e.g. Hospital bill for my father's surgery" className={textareaCls} />
          </Field>
        </div>

        {/* What it means for your pay */}
        <aside className="space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D] md:self-start" aria-live="polite">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Deducted each month</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{installment ? pkr(installment) : 'PKR —'}</p>
            {share !== null && installment > 0 && (
              <p className={cn('mt-1 text-xs', share > 40 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400')}>
                {share}% of your gross salary{share > 40 ? ', a large share of your pay' : ''}
              </p>
            )}
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Starts</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{monthName(start, 'long')}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">Paid off</dt>
              <dd className="font-semibold text-slate-900 dark:text-white">{monthName(addMonths(start, form.tenure - 1), 'long')}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">You repay</dt>
              <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{amountPaisa ? `PKR ${amt(amountPaisa)}` : '—'}</dd>
            </div>
          </dl>
          {preview.length > 0 && (
            <div className="border-t border-slate-200 pt-3 dark:border-[#1A3125]">
              <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CalendarClock className="h-3.5 w-3.5" /> {form.tenure} deduction{form.tenure === 1 ? '' : 's'}
              </p>
              <InstallmentStrip schedule={preview} height="h-2" />
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Your manager, then HR, then final approval review it. If approval comes after the first deduction month, deductions start with the next open payroll.
          </p>
        </aside>
      </form>
    </Dialog>
  );
}

export default LoanApplyModal;
