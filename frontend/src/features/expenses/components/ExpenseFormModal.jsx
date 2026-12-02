/**
 * @file ExpenseFormModal.jsx
 * @description Submit an expense claim: pick the category (its limits and receipt rule show up front),
 * the amount (checked against the per-claim and monthly limits), the date, what it was for, and the
 * receipt (drag and drop, image or PDF up to 5 MB). Amounts are typed in PKR and sent in paisa.
 */

import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, FileText, ReceiptText, Trash2, UploadCloud } from 'lucide-react';
import { useGetExpenseCategoriesQuery, useApplyExpenseMutation } from '../expensesApi.js';
import { cn } from '../../../lib/utils.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { LimitMeter, pkr, todayIso } from './expenseUi.jsx';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_BYTES = 5 * 1024 * 1024;
const LATE_DAYS = 90;
const EMPTY = { categoryId: '', amountPkr: '', expenseDate: todayIso(), description: '' };

export default function ExpenseFormModal({ isOpen, onClose, usedThisMonth = {} }) {
  const { data: categoriesData } = useGetExpenseCategoriesQuery(undefined, { skip: !isOpen });
  const [applyExpense, { isLoading }] = useApplyExpenseMutation();
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setForm({ ...EMPTY, expenseDate: todayIso() });
    setFile(null);
    setPreview(null);
    setTouched(false);
    setServerError('');
  }, [isOpen]);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const categories = (categoriesData?.data || []).filter((c) => c.isActive);
  const cat = categories.find((c) => c._id === form.categoryId);
  const amount = Math.round((parseFloat(form.amountPkr) || 0) * 100);
  const used = cat ? usedThisMonth[cat._id] || 0 : 0;
  // The monthly meter counts this month's claims; a claim dated in another month is checked by the server
  const sameMonth = form.expenseDate.slice(0, 7) === todayIso().slice(0, 7);
  const ageDays = Math.floor((Date.now() - new Date(`${form.expenseDate}T00:00:00`).getTime()) / 86400000);

  const errors = {
    category: !cat ? 'Choose what the expense was for.' : null,
    amount:
      amount <= 0
        ? 'Enter the amount you spent.'
        : cat?.maxLimitPaisa > 0 && amount > cat.maxLimitPaisa
          ? `${cat.name} claims are limited to ${pkr(cat.maxLimitPaisa)} each.`
          : cat?.monthlyLimitPaisa > 0 && sameMonth && used + amount > cat.monthlyLimitPaisa
            ? `Only ${pkr(Math.max(0, cat.monthlyLimitPaisa - used))} of your monthly ${cat.name} limit is left.`
            : null,
    date: !form.expenseDate ? 'Enter when you spent it.' : form.expenseDate > todayIso() ? 'The date cannot be in the future.' : null,
    description: form.description.trim().length < 5 ? 'Say what it was for (at least 5 characters).' : null,
    receipt: cat?.requiresReceipt && !file ? `A receipt is required for ${cat.name}.` : null
  };
  const valid = !Object.values(errors).some(Boolean);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pick = (f) => {
    if (!f) return;
    if (!TYPES.includes(f.type)) return toast.error('Use a JPG, PNG, WEBP image or a PDF.');
    if (f.size > MAX_BYTES) return toast.error('The receipt must be 5 MB or smaller.');
    setFile(f);
    setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
  };
  const clearFile = () => {
    setFile(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    setServerError('');
    if (!valid) return;
    const body = new FormData();
    body.append('categoryId', form.categoryId);
    body.append('amount', String(amount));
    body.append('expenseDate', form.expenseDate);
    body.append('description', form.description.trim());
    if (file) body.append('receipt', file);
    try {
      const res = await applyExpense(body).unwrap();
      toast.success(`Claim ${res?.data?.claimNumber || ''} submitted`, { description: 'You will be notified when it is reviewed.' });
      onClose();
    } catch (err) {
      setServerError(err?.data?.message || 'The claim could not be submitted. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={ReceiptText}
      width="max-w-2xl"
      title="New expense claim"
      subtitle="Claim back what you spent on company business."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="submit" form="expense-form" className={btn.primary} disabled={isLoading}>
            {isLoading ? 'Submitting…' : amount > 0 ? `Submit ${pkr(amount)}` : 'Submit claim'}
          </button>
        </>
      }
    >
      <form id="expense-form" onSubmit={submit} noValidate className="space-y-5">
        {serverError && (
          <p role="alert" className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {serverError}
          </p>
        )}

        <Field label="Category" error={touched && errors.category}>
          {categories.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-[#1A3125]">No expense categories are set up yet. Ask HR to add them.</p>
          ) : (
            <div role="radiogroup" aria-label="Category" className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {categories.map((c) => {
                const on = form.categoryId === c._id;
                return (
                  <label
                    key={c._id}
                    className={cn(
                      'flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
                      on ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 hover:border-slate-300 dark:border-[#1A3125] dark:hover:border-[#24402F]'
                    )}
                  >
                    <input type="radio" name="expense-category" value={c._id} checked={on} onChange={set('categoryId')} className="sr-only" />
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-white">{c.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">{c.code}</span>
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {c.maxLimitPaisa ? `Up to ${pkr(c.maxLimitPaisa)} a claim` : 'No per-claim limit'}
                      {c.monthlyLimitPaisa ? `, ${pkr(c.monthlyLimitPaisa)} a month` : ''}
                      {c.requiresReceipt ? ', receipt needed' : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount" htmlFor="expense-amount" error={touched && errors.amount}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input id="expense-amount" type="number" inputMode="decimal" min="1" step="0.01" value={form.amountPkr} onChange={set('amountPkr')} placeholder="2,500" className={cn(inputCls, 'pl-12 text-base font-semibold tabular-nums')} />
            </div>
          </Field>
          <Field label="Spent on" htmlFor="expense-date" error={touched && errors.date}>
            <input id="expense-date" type="date" max={todayIso()} value={form.expenseDate} onChange={set('expenseDate')} className={inputCls} />
          </Field>
        </div>

        {cat?.monthlyLimitPaisa > 0 && sameMonth && <LimitMeter used={used} limit={cat.monthlyLimitPaisa} adding={amount} label={`${cat.name} this month`} />}
        {ageDays > LATE_DAYS && (
          <p className="flex gap-2 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" /> This was spent {ageDays} days ago. You can still claim it, but your reviewer will see it was submitted late.
          </p>
        )}

        <Field label="What was it for?" htmlFor="expense-description" error={touched && errors.description} hint={`${form.description.length}/500`}>
          <textarea id="expense-description" rows={2} maxLength={500} value={form.description} onChange={set('description')} placeholder="e.g. Taxi to the client office in Gulberg for the contract signing" className={textareaCls} />
        </Field>

        <Field label="Receipt" optional={cat && !cat.requiresReceipt} error={touched && errors.receipt}>
          <input ref={fileRef} type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" className="sr-only" id="expense-receipt" aria-label="Receipt file" onChange={(e) => pick(e.target.files?.[0])} />
          {file ? (
            <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              {preview ? (
                <img src={preview} alt="Receipt preview" className="h-14 w-14 shrink-0 rounded-md object-cover ring-1 ring-emerald-200 dark:ring-emerald-900" />
              ) : (
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-md bg-white text-emerald-700 ring-1 ring-emerald-200 dark:bg-[#111D17] dark:ring-emerald-900">
                  <FileText className="h-6 w-6" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{file.name}</p>
                <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB</p>
              </div>
              <button type="button" onClick={clearFile} className={btn.ghost} aria-label="Remove receipt">
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
          ) : (
            <label
              htmlFor="expense-receipt"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pick(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors',
                dragging ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 hover:border-[#00C471]/60 dark:border-[#1A3125]'
              )}
            >
              <UploadCloud className={cn('h-7 w-7', dragging ? 'text-[#00C471]' : 'text-slate-400')} />
              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">Drop the receipt here, or choose a file</span>
              <span className="text-xs text-slate-500">Photo or PDF, up to 5 MB</span>
            </label>
          )}
        </Field>
      </form>
    </Dialog>
  );
}
