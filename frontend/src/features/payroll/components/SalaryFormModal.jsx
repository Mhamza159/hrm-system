/**
 * @file SalaryFormModal.jsx
 * @description Assign a first salary to an employee. The picker only offers employees who have no
 * active salary yet (from the coverage summary), so assigning never hits "already has a salary".
 * Props are unchanged: { isOpen, onClose, onSuccess, initialEmployeeId, employee }.
 */

import React, { useState, useEffect } from 'react';
import { X, Wallet, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateSalaryStructureMutation, useGetSalarySummaryQuery } from '../payrollApi.js';
import { SalaryComponents, StatutoryFields, GrossPreview, salaryPayload, pkr, fieldCls } from './SalaryFields.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Select } from '../../../components/common/Select.jsx';

const today = () => new Date().toISOString().split('T')[0];
const EMPTY = {
  employeeId: '',
  effectiveFrom: today(),
  basicSalary: '',
  houseRentAllowance: '',
  medicalAllowance: '',
  conveyanceAllowance: '',
  otherAllowances: '',
  eobiEnabled: true,
  pessiEnabled: false,
  providentFundEnabled: false,
  providentFundRate: 0
};

export function SalaryFormModal({ isOpen, onClose, onSuccess, initialEmployeeId = '', employee = null }) {
  const [form, setForm] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState('');
  const { user } = useAuth();
  const { isSuperAdmin } = usePermission();
  const myEmployeeId = String(user?.employeeId?._id || user?.employeeId || '');

  const { data: summaryRes, isFetching: isLoadingPeople } = useGetSalarySummaryQuery(undefined, { skip: !isOpen || Boolean(employee) });
  // Nobody assigns their own pay (the API refuses it too)
  const candidates = (summaryRes?.data?.unassigned || []).filter((e) => isSuperAdmin || String(e._id) !== myEmployeeId);
  const target = employee || candidates.find((e) => String(e._id) === String(form.employeeId || initialEmployeeId));
  const isLocked = Boolean(employee || (initialEmployeeId && target));

  const [createSalaryStructure, { isLoading }] = useCreateSalaryStructureMutation();

  useEffect(() => {
    if (!isOpen) return undefined;
    setForm({ ...EMPTY, effectiveFrom: today(), employeeId: employee?._id || initialEmployeeId || '' });
    setErrorMessage('');
    const onKey = (e) => e.key === 'Escape' && !isLoading && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialEmployeeId, employee]);

  if (!isOpen) return null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!form.employeeId) return setErrorMessage('Choose the employee this salary is for.');
    if (pkr(form.basicSalary) <= 0) return setErrorMessage('Basic salary must be more than zero.');
    try {
      await createSalaryStructure({ employeeId: form.employeeId, effectiveFrom: form.effectiveFrom, ...salaryPayload(form) }).unwrap();
      toast.success(`Salary assigned${target?.name ? ` to ${target.name}` : ''}. They’ll be included in the next payroll.`);
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMessage(err?.data?.message || err?.message || 'Could not assign the salary.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="salary-form-title" onClick={() => !isLoading && onClose()} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden animate-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#00C471] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </span>
            <div>
              <h2 id="salary-form-title" className="text-base font-bold text-slate-900 dark:text-white">Assign salary</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Monthly amounts in PKR. Payroll pays from the effective date.</p>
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

            <section className="grid grid-cols-1 sm:grid-cols-[1fr_11rem] gap-4">
              {isLocked && target ? (
                <div>
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Employee</span>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2">
                    <PersonAvatar name={target.name} src={target.avatar} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{target.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{[target.employeeCode, target.departmentId?.name || target.department?.name].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <label className="block">
                  <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Employee <span className="text-rose-500">*</span>
                  </span>
                  <Select id="sal-employee" required value={form.employeeId} onChange={(e) => set({ employeeId: e.target.value })} className={fieldCls}>
                    <option value="">{isLoadingPeople ? 'Loading…' : candidates.length ? 'Choose an employee' : 'Everyone already has a salary'}</option>
                    {candidates.map((emp) => (
                      <option key={emp._id} value={emp._id}>
                        {emp.name} ({emp.employeeCode})
                      </option>
                    ))}
                  </Select>
                  <span className="block mt-1 text-[11px] text-slate-500">Only employees without a salary are listed. Use Revise to change an existing one.</span>
                </label>
              )}
              <label className="block">
                <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Effective from <span className="text-rose-500">*</span>
                </span>
                <input id="sal-effective" type="date" required value={form.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} className={fieldCls} />
              </label>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Monthly pay</h3>
              <SalaryComponents form={form} set={set} />
              <GrossPreview form={form} />
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">Statutory deductions</h3>
              <StatutoryFields form={form} set={set} />
            </section>
          </div>

          <footer className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
            <button type="button" disabled={isLoading} onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={isLoading} className="h-9 px-5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-2">
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isLoading ? 'Saving…' : 'Assign salary'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default SalaryFormModal;
