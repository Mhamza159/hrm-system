/**
 * @file SalaryRevisionModal.jsx
 * @description Revise an employee's salary: starts from the current amounts and deductions, shows the
 * change live, needs a reason, and must start after the current salary (the API enforces this too).
 * Props are unchanged: { isOpen, onClose, currentStructure, onSuccess }.
 */

import React, { useState, useEffect } from 'react';
import { X, TrendingUp, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useReviseSalaryStructureMutation } from '../payrollApi.js';
import { SalaryComponents, StatutoryFields, GrossPreview, salaryPayload, pkr, fieldCls, SALARY_PARTS } from './SalaryFields.jsx';
import { formatPkr } from './PayrollParts.jsx';

const isoDay = (d) => new Date(d).toISOString().split('T')[0];
const dayAfter = (d) => isoDay(new Date(new Date(d).getTime() + 86_400_000));

export function SalaryRevisionModal({ isOpen, onClose, currentStructure, onSuccess }) {
  const [form, setForm] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
  const [reviseSalaryStructure, { isLoading }] = useReviseSalaryStructureMutation();

  const minDate = currentStructure?.effectiveFrom ? dayAfter(currentStructure.effectiveFrom) : undefined;

  useEffect(() => {
    if (!isOpen || !currentStructure) return undefined;
    const todayIso = isoDay(new Date());
    setForm({
      ...Object.fromEntries(SALARY_PARTS.map((p) => [p.key, String((currentStructure[p.key] || 0) / 100)])),
      effectiveFrom: minDate && minDate > todayIso ? minDate : todayIso,
      eobiEnabled: currentStructure.eobiEnabled ?? true,
      pessiEnabled: currentStructure.pessiEnabled ?? false,
      providentFundEnabled: currentStructure.providentFundEnabled ?? false,
      providentFundRate: currentStructure.providentFundRate || 0,
      revisionReason: ''
    });
    setErrorMessage('');
    const onKey = (e) => e.key === 'Escape' && !isLoading && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStructure, isOpen]);

  if (!isOpen || !currentStructure) return null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const employee = typeof currentStructure.employeeId === 'object' ? currentStructure.employeeId : null;
  const previousGross = (currentStructure.grossSalary || 0) / 100;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (pkr(form.basicSalary) <= 0) return setErrorMessage('Basic salary must be more than zero.');
    if ((form.revisionReason || '').trim().length < 3) return setErrorMessage('Write why the salary is changing (at least 3 characters).');
    if (minDate && form.effectiveFrom < minDate) return setErrorMessage(`The new salary must start on or after ${minDate}.`);
    try {
      await reviseSalaryStructure({
        employeeId: currentStructure.employeeId?._id || currentStructure.employeeId,
        effectiveFrom: form.effectiveFrom,
        ...salaryPayload(form),
        revisionReason: form.revisionReason.trim()
      }).unwrap();
      toast.success(`Salary revised${employee?.name ? ` for ${employee.name}` : ''}. Payroll uses it from ${form.effectiveFrom}.`);
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMessage(err?.data?.message || err?.message || 'Could not revise the salary.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="salary-revise-title" onClick={() => !isLoading && onClose()} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden animate-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#00C471] flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </span>
            <div>
              <h2 id="salary-revise-title" className="text-base font-bold text-slate-900 dark:text-white">
                Revise salary{employee?.name ? ` · ${employee.name}` : ''}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Now {formatPkr(currentStructure.grossSalary)} a month since{' '}
                {new Date(currentStructure.effectiveFrom).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}. The current salary stays in history.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={isLoading} aria-label="Close" className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50">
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

            <section className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">New monthly pay</h3>
                <label className="block w-44">
                  <span className="block mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">Effective from *</span>
                  <input id="sal-effective" type="date" required min={minDate} value={form.effectiveFrom || ''} onChange={(e) => set({ effectiveFrom: e.target.value })} className={fieldCls} />
                </label>
              </div>
              <SalaryComponents form={form} set={set} />
              <GrossPreview form={form} previousGross={previousGross} />
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Statutory deductions</h3>
              <StatutoryFields form={form} set={set} />
            </section>

            <label className="block">
              <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Reason <span className="text-rose-500">*</span>
              </span>
              <textarea
                id="sal-reason"
                rows={2}
                maxLength={500}
                value={form.revisionReason || ''}
                onChange={(e) => set({ revisionReason: e.target.value })}
                placeholder="e.g. Annual increment after performance review"
                className={fieldCls + ' resize-y min-h-[4rem]'}
              />
            </label>
          </div>

          <footer className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
            <button type="button" disabled={isLoading} onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={isLoading} className="h-9 px-5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-2">
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isLoading ? 'Saving…' : 'Save revision'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default SalaryRevisionModal;
