/**
 * @file EarlyPrepaymentModal.jsx
 * @description Record money an employee repaid directly (bank transfer or cash): a part payment
 * retires installments from the end of the schedule; the full balance closes the loan.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Banknote, Landmark, ReceiptText } from 'lucide-react';
import { usePrepayLoanMutation } from '../loansApi.js';
import { cn } from '../../../lib/utils.js';
import { Dialog, Field, Choice, Progress, TypeTag, btn, inputCls, pkr, personName } from './loanParts.jsx';

export function EarlyPrepaymentModal({ isOpen, onClose, loan }) {
  const [prepayLoan, { isLoading: isSubmitting }] = usePrepayLoanMutation();
  const [amountPkr, setAmountPkr] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');
  const [touched, setTouched] = useState(false);

  const remaining = loan?.remainingBalance || 0;
  useEffect(() => {
    if (!isOpen || !loan) return;
    setAmountPkr(String(remaining / 100));
    setPaymentMethod('bank_transfer');
    setReference('');
    setTouched(false);
  }, [isOpen, loan?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!loan) return <Dialog open={false} onClose={onClose} />;

  const paying = Math.round((parseFloat(amountPkr) || 0) * 100);
  const after = Math.max(0, remaining - paying);
  const full = paying >= remaining;
  const amountError = paying <= 0 ? 'Enter the amount received.' : paying > remaining ? `At most ${pkr(remaining)} is owed.` : null;
  const refError = reference.trim().length < 2 ? 'Enter the receipt or transaction reference.' : null;
  const repaidAfter = loan.amount ? Math.round(((loan.amount - after) / loan.amount) * 100) : 0;

  const submit = async () => {
    setTouched(true);
    if (amountError || refError) return;
    try {
      await prepayLoan({ id: loan._id, amount: paying, paymentMethod, reference: reference.trim() }).unwrap();
      toast.success(full ? `${loan.loanId} repaid in full and closed` : `${pkr(paying)} recorded against ${loan.loanId}`);
      onClose?.();
    } catch (err) {
      toast.error(err?.data?.message || 'The repayment could not be recorded. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      icon={ReceiptText}
      title="Record a repayment"
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{loan.loanId}</span>
          <TypeTag type={loan.type} />
          <span>{personName(loan.employeeId)}</span>
        </span>
      }
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isSubmitting || Boolean(amountError) || Boolean(refError)}>
            {isSubmitting ? 'Recording…' : full ? 'Record and close loan' : `Record ${pkr(paying)}`}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D]">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Owed now</p>
            <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{pkr(remaining)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Owed after this</p>
            <p className={cn('text-lg font-bold tabular-nums', after === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900 dark:text-white')}>{after === 0 ? 'Nothing' : pkr(after)}</p>
          </div>
          <div className="col-span-2">
            <Progress value={repaidAfter} label="Repaid after this payment" />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {full ? 'The loan closes and no more deductions are made.' : `${repaidAfter}% repaid afterwards. Payroll deductions continue; the last installments are dropped first.`}
            </p>
          </div>
        </section>

        <Field label="Amount received" htmlFor="prepay-amount" error={touched && amountError}>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
            <input id="prepay-amount" type="number" inputMode="decimal" min="1" step="1" value={amountPkr} onChange={(e) => setAmountPkr(e.target.value)} className={cn(inputCls, 'pl-12 font-semibold tabular-nums')} />
          </div>
          <div className="flex gap-1.5 pt-1">
            <button type="button" className={btn.ghost} onClick={() => setAmountPkr(String(remaining / 100))}>
              Full balance
            </button>
            {loan.monthlyInstallment > 0 && loan.monthlyInstallment < remaining && (
              <button type="button" className={btn.ghost} onClick={() => setAmountPkr(String(loan.monthlyInstallment / 100))}>
                One installment
              </button>
            )}
          </div>
        </Field>

        <Field label="Received by">
          <Choice
            name="prepay-method"
            value={paymentMethod}
            onChange={setPaymentMethod}
            options={[
              { value: 'bank_transfer', label: 'Bank transfer', icon: Landmark },
              { value: 'cash', label: 'Cash', icon: Banknote }
            ]}
          />
        </Field>

        <Field label={paymentMethod === 'cash' ? 'Receipt number' : 'Transaction reference'} htmlFor="prepay-ref" error={touched && refError}>
          <input id="prepay-ref" className={inputCls} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder={paymentMethod === 'cash' ? 'e.g. CR-0045' : 'e.g. FT-20261027-8910'} />
        </Field>
      </div>
    </Dialog>
  );
}

export default EarlyPrepaymentModal;
