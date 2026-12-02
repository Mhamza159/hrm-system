/**
 * @file ExpenseCategoryModal.jsx
 * @description Create or edit an expense category: name and code, what one claim may be, what one
 * employee may claim per month, whether a receipt is required, and whether it is open for claims.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Tag } from 'lucide-react';
import { useCreateExpenseCategoryMutation, useUpdateExpenseCategoryMutation } from '../expensesApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { pkr } from './expenseUi.jsx';

const EMPTY = { name: '', code: '', description: '', maxLimitPkr: '', monthlyLimitPkr: '', requiresReceipt: true, isActive: true };
const toPaisa = (v) => (v === '' || v === null ? 0 : Math.round(parseFloat(v) * 100) || 0);

function Toggle({ id, checked, onChange, label, hint }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
      <span>
        <span className="block text-[13px] font-semibold text-slate-900 dark:text-white">{label}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span className="h-5 w-9 rounded-full bg-slate-300 transition-colors peer-checked:bg-[#00C471] peer-focus-visible:ring-2 peer-focus-visible:ring-[#00C471]/40 dark:bg-slate-600" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export default function ExpenseCategoryModal({ isOpen, onClose, category = null }) {
  const isEditing = Boolean(category);
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [createCategory, { isLoading: creating }] = useCreateExpenseCategoryMutation();
  const [updateCategory, { isLoading: updating }] = useUpdateExpenseCategoryMutation();
  const busy = creating || updating;

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    setForm(
      category
        ? {
            name: category.name || '',
            code: category.code || '',
            description: category.description || '',
            maxLimitPkr: category.maxLimitPaisa ? String(category.maxLimitPaisa / 100) : '',
            monthlyLimitPkr: category.monthlyLimitPaisa ? String(category.monthlyLimitPaisa / 100) : '',
            requiresReceipt: category.requiresReceipt ?? true,
            isActive: category.isActive ?? true
          }
        : EMPTY
    );
  }, [isOpen, category]);

  const perClaim = toPaisa(form.maxLimitPkr);
  const monthly = toPaisa(form.monthlyLimitPkr);
  const errors = {
    name: form.name.trim().length < 2 ? 'Give the category a name.' : null,
    code: form.code.trim().length < 2 ? 'Give it a short code, e.g. TRAVEL.' : null,
    monthly: monthly > 0 && perClaim > monthly ? 'The monthly limit must be at least the per-claim limit.' : null
  };
  const valid = !Object.values(errors).some(Boolean);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!valid) return;
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      description: form.description.trim(),
      maxLimitPaisa: perClaim,
      monthlyLimitPaisa: monthly,
      requiresReceipt: form.requiresReceipt,
      isActive: form.isActive
    };
    try {
      if (isEditing) await updateCategory({ id: category._id, ...payload }).unwrap();
      else await createCategory(payload).unwrap();
      toast.success(isEditing ? `${payload.name} updated` : `${payload.name} added`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The category could not be saved.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={busy}
      icon={Tag}
      title={isEditing ? `Edit ${category.name}` : 'New expense category'}
      subtitle="Limits apply to new claims; claims already submitted keep the rules they were made under."
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="category-form" className={btn.primary} disabled={busy}>
            {busy ? 'Saving…' : isEditing ? 'Save changes' : 'Add category'}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1.6fr_1fr]">
          <Field label="Name" htmlFor="cat-name" error={touched && errors.name}>
            <input id="cat-name" className={inputCls} value={form.name} maxLength={100} onChange={set('name')} placeholder="e.g. Travel and commute" />
          </Field>
          <Field label="Code" htmlFor="cat-code" error={touched && errors.code} hint={isEditing ? 'Fixed once created' : undefined}>
            <input id="cat-code" className={cn(inputCls, 'font-mono uppercase')} value={form.code} maxLength={30} disabled={isEditing} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="TRAVEL" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Limit per claim" htmlFor="cat-limit" hint={perClaim ? `Claims above ${pkr(perClaim)} are refused` : 'Leave empty for no limit'}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input id="cat-limit" type="number" min="0" step="100" className={cn(inputCls, 'pl-12 tabular-nums')} value={form.maxLimitPkr} onChange={set('maxLimitPkr')} placeholder="No limit" />
            </div>
          </Field>
          <Field label="Limit per employee per month" htmlFor="cat-monthly" error={touched && errors.monthly} hint={monthly ? `${pkr(monthly)} each calendar month` : 'Leave empty for no monthly limit'}>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input id="cat-monthly" type="number" min="0" step="100" className={cn(inputCls, 'pl-12 tabular-nums')} value={form.monthlyLimitPkr} onChange={set('monthlyLimitPkr')} placeholder="No limit" />
            </div>
          </Field>
        </div>

        <Field label="Guidance for employees" htmlFor="cat-desc" optional>
          <textarea id="cat-desc" rows={2} maxLength={500} className={textareaCls} value={form.description} onChange={set('description')} placeholder="e.g. Taxi, ride-hailing and fuel for client visits. Not daily commute." />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle id="cat-receipt" checked={form.requiresReceipt} onChange={(v) => setForm((f) => ({ ...f, requiresReceipt: v }))} label="Receipt required" hint="Claims without a receipt are refused." />
          <Toggle id="cat-active" checked={form.isActive} onChange={(v) => setForm((f) => ({ ...f, isActive: v }))} label="Open for claims" hint="Turn off to stop new claims without archiving." />
        </div>
      </form>
    </Dialog>
  );
}
