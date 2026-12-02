/**
 * @file ExpenseReimburseModal.jsx
 * @description Pay an approved claim: directly now (bank transfer or cash, with a reference), or
 * with the next salary (added untaxed to the payslip and marked paid when that payroll is paid).
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Banknote, CalendarClock, CreditCard } from 'lucide-react';
import { useReimburseExpenseMutation } from '../expensesApi.js';
import { PersonRow } from '../../../components/common/Person.jsx';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { pkr } from './expenseUi.jsx';

export default function ExpenseReimburseModal({ isOpen, onClose, expense = null }) {
  const [reimburseExpense, { isLoading }] = useReimburseExpenseMutation();
  const queued = expense?.reimbursement?.method === 'payroll';
  const [method, setMethod] = useState('direct');
  const [paymentReference, setPaymentReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMethod('direct');
    setPaymentReference('');
    setRemarks('');
    setTouched(false);
  }, [isOpen, expense?._id]);

  if (!expense) return <Dialog open={false} onClose={onClose} />;
  const amount = expense.approvedAmount ?? expense.amount;
  const refError = method === 'direct' && paymentReference.trim().length < 2 ? 'Enter the transfer reference or cash voucher number.' : null;

  const submit = async () => {
    setTouched(true);
    if (refError) return;
    try {
      await reimburseExpense({ id: expense._id, method, paymentReference: paymentReference.trim() || undefined, remarks: remarks.trim() || undefined }).unwrap();
      toast.success(method === 'direct' ? `${expense.claimNumber} paid, ${pkr(amount)}` : `${expense.claimNumber} added to the next payroll`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The payment could not be recorded. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Banknote}
      title={`Pay ${expense.claimNumber}`}
      subtitle={expense.categoryId?.name}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading || Boolean(refError && touched)}>
            {isLoading ? 'Saving…' : method === 'direct' ? `Mark ${pkr(amount)} as paid` : 'Add to next payroll'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D]">
          <PersonRow person={expense.applicant} />
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Approved</p>
            <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{pkr(amount)}</p>
          </div>
        </section>

        {queued && <p className="rounded-lg bg-cyan-50 px-3 py-2 text-xs text-cyan-900 dark:bg-cyan-950/30 dark:text-cyan-200">This claim is waiting for the next payroll. Pay it directly only if it cannot wait.</p>}

        <Field label="How is it paid?">
          <Choice
            name="pay-method"
            value={method}
            onChange={setMethod}
            options={[
              { value: 'direct', label: 'Pay now', description: 'Bank transfer or cash, recorded with a reference', icon: CreditCard },
              { value: 'payroll', label: 'With next salary', description: queued ? 'Already queued' : 'Added untaxed to the next payslip', icon: CalendarClock, disabled: queued }
            ]}
          />
        </Field>

        {method === 'direct' ? (
          <Field label="Payment reference" htmlFor="pay-ref" error={touched && refError}>
            <input id="pay-ref" className={inputCls} value={paymentReference} maxLength={100} onChange={(e) => setPaymentReference(e.target.value)} placeholder="e.g. IBFT-HBL-982312 or Cash voucher 812" />
          </Field>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">It appears on the next payroll run as “Expense Reimbursement ({expense.claimNumber})” and is marked paid when that payroll is paid.</p>
        )}

        <Field label="Note" htmlFor="pay-note" optional>
          <textarea id="pay-note" rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} className={textareaCls} placeholder="Anything finance should know" />
        </Field>
      </div>
    </Dialog>
  );
}
