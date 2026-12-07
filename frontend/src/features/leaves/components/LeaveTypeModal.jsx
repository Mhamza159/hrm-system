/**
 * @file LeaveTypeModal.jsx
 * @description Add / edit a leave type. Taking a type out of use is done with Archive on the list,
 * not from this form, so a type is either active or archived (no third state).
 */

import React, { useState, useEffect } from 'react';
import { X, Layers, AlertCircle, Loader2, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateLeaveTypeMutation, useUpdateLeaveTypeMutation } from '../leavesApi.js';
import { cn } from '../../../lib/utils.js';

const EMPTY = {
  name: '',
  code: '',
  description: '',
  daysPerYear: 14,
  isPaid: true,
  carryForwardMax: 0,
  requiresAttachment: false,
  minDaysForAttachment: 3,
  genderConstraint: 'any'
};

const fieldCls =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-colors';

function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
            value === o.value ? 'bg-white dark:bg-[#111D17] text-slate-900 dark:text-white shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, hint, children }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-xs font-bold text-slate-900 dark:text-white">{title}</h3>
        {hint && <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function LeaveTypeModal({ isOpen, onClose, leaveType }) {
  const isEditMode = Boolean(leaveType);
  const [form, setForm] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState('');

  const [createLeaveType, { isLoading: isCreating }] = useCreateLeaveTypeMutation();
  const [updateLeaveType, { isLoading: isUpdating }] = useUpdateLeaveTypeMutation();
  const isSubmitting = isCreating || isUpdating;

  useEffect(() => {
    setForm(
      leaveType
        ? {
            name: leaveType.name || '',
            code: leaveType.code || '',
            description: leaveType.description || '',
            daysPerYear: leaveType.daysPerYear ?? 14,
            isPaid: leaveType.isPaid ?? true,
            carryForwardMax: leaveType.carryForwardMax ?? 0,
            requiresAttachment: leaveType.requiresAttachment ?? false,
            minDaysForAttachment: leaveType.minDaysForAttachment ?? 3,
            genderConstraint: leaveType.genderConstraint || 'any'
          }
        : EMPTY
    );
    setErrorMessage('');
  }, [leaveType, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && !isSubmitting && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const name = form.name.trim();
    const code = form.code.trim();
    const days = Number(form.daysPerYear);
    const carry = Number(form.carryForwardMax);
    if (name.length < 2) return setErrorMessage('Give the leave type a name (at least 2 characters).');
    if (code.length < 2) return setErrorMessage('The code needs at least 2 characters, e.g. ANNUAL.');
    if (!Number.isFinite(days) || days < 0 || days > 365) return setErrorMessage('Days per year must be between 0 and 365.');
    if (!Number.isFinite(carry) || carry < 0 || carry > 100) return setErrorMessage('Carry forward must be between 0 and 100 days.');

    const body = {
      ...form,
      name,
      code,
      description: form.description.trim(),
      daysPerYear: days,
      carryForwardMax: carry,
      minDaysForAttachment: Number(form.minDaysForAttachment) || 1
    };
    try {
      if (isEditMode) {
        await updateLeaveType({ id: leaveType._id, ...body }).unwrap();
        toast.success(`'${name}' updated. Employee balances were refreshed.`);
      } else {
        await createLeaveType(body).unwrap();
        toast.success(`'${name}' added. Eligible employees now have ${days} day(s) for it.`);
      }
      onClose();
    } catch (err) {
      setErrorMessage(err?.data?.message || err?.message || 'Could not save the leave type.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-type-modal-title"
      onClick={() => !isSubmitting && onClose()}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden animate-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]"
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#00C471] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </span>
            <div>
              <h2 id="leave-type-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {isEditMode ? `Edit ${leaveType.name}` : 'Add a leave type'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saving updates every eligible employee’s balance for this year.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {errorMessage && (
              <div role="alert" className="flex items-start gap-2 p-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Section title="Basics">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_9rem] gap-4">
                <label className="block">
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Name <span className="text-rose-500">*</span>
                  </span>
                  <input id="lt-name" type="text" required maxLength={100} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Annual Leave" className={fieldCls} />
                </label>
                <label className="block">
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Code <span className="text-rose-500">*</span>
                  </span>
                  <input
                    id="lt-code"
                    type="text"
                    required
                    maxLength={20}
                    value={form.code}
                    onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/\s+/g, '_') })}
                    placeholder="ANNUAL"
                    className={cn(fieldCls, 'font-mono font-semibold tracking-wide')}
                  />
                </label>
              </div>
              <label className="block">
                <span className="flex items-baseline justify-between mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Description
                  <span className="font-normal text-[11px] text-slate-400 tabular-nums">{form.description.length}/500</span>
                </span>
                <textarea
                  id="lt-description"
                  rows={2}
                  maxLength={500}
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                  placeholder="Who it is for and when to use it. Employees see this when applying."
                  className={cn(fieldCls, 'resize-y min-h-[4rem]')}
                />
              </label>
            </Section>

            <Section title="Allowance" hint="Days each eligible employee gets per calendar year.">
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Days per year <span className="text-rose-500">*</span>
                  </span>
                  <input id="lt-days" type="number" min={0} max={365} step={0.5} required value={form.daysPerYear} onChange={(e) => set({ daysPerYear: e.target.value })} className={cn(fieldCls, 'tabular-nums')} />
                </label>
                <label className="block">
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Carry to next year (max)</span>
                  <input id="lt-carry" type="number" min={0} max={100} value={form.carryForwardMax} onChange={(e) => set({ carryForwardMax: e.target.value })} className={cn(fieldCls, 'tabular-nums')} />
                  <span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400">0 means unused days lapse.</span>
                </label>
              </div>
            </Section>

            <Section title="Rules">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Pay</span>
                  <Segmented
                    label="Pay"
                    value={form.isPaid}
                    onChange={(v) => set({ isPaid: v })}
                    options={[
                      { value: true, label: 'Paid' },
                      { value: false, label: 'Unpaid' }
                    ]}
                  />
                  <span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {form.isPaid ? 'No salary deduction. Can be encashed.' : 'Days taken are deducted in payroll.'}
                  </span>
                </div>
                <div>
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Who can take it</span>
                  <Segmented
                    label="Who can take it"
                    value={form.genderConstraint}
                    onChange={(v) => set({ genderConstraint: v })}
                    options={[
                      { value: 'any', label: 'Everyone' },
                      { value: 'female', label: 'Women' },
                      { value: 'male', label: 'Men' }
                    ]}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                      <Paperclip className="w-4 h-4" />
                    </span>
                    <span>
                      <span className="block text-xs font-bold text-slate-900 dark:text-white">Require a document</span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">e.g. a medical certificate for longer sick leave</span>
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={form.requiresAttachment}
                    onChange={(e) => set({ requiresAttachment: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 accent-[#00C471] cursor-pointer"
                  />
                </label>
                {form.requiresAttachment && (
                  <label className="flex items-center gap-2 pl-12 text-xs text-slate-600 dark:text-slate-300">
                    When the leave is
                    <input
                      id="lt-min-days"
                      type="number"
                      min={1}
                      max={30}
                      value={form.minDaysForAttachment}
                      onChange={(e) => set({ minDaysForAttachment: e.target.value })}
                      className="w-16 h-8 px-2 text-center text-sm font-semibold tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                    days or longer
                  </label>
                )}
              </div>
            </Section>
          </div>

          <footer className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Add leave type'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default LeaveTypeModal;
