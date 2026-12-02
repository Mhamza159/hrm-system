/**
 * @file OfferLetterModal.jsx
 * @description Write and issue an offer: monthly salary, allowances, joining date and probation.
 * The draft letter can be previewed before it is issued; the candidate is emailed on issue.
 */

import React, { useEffect, useState } from 'react';
import { FileSignature, Plus, Trash2, Eye } from 'lucide-react';
import { useIssueOfferLetterMutation, useLazyGetOfferPdfUrlQuery } from '../recruitmentApi.js';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { rupees, salaryRange, useFileOpener, emailToast } from './recruitmentParts.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const toPaisa = (v) => Math.round((Number(v) || 0) * 100);

export const OfferLetterModal = ({ isOpen, onClose, candidate }) => {
  const [salary, setSalary] = useState('');
  const [joining, setJoining] = useState('');
  const [probation, setProbation] = useState(3);
  const [allowances, setAllowances] = useState([]);
  const [error, setError] = useState('');
  const [issueOfferLetter, { isLoading }] = useIssueOfferLetterMutation();
  const [triggerPdf] = useLazyGetOfferPdfUrlQuery();
  const [openPdf, previewing] = useFileOpener(triggerPdf);

  useEffect(() => {
    if (!isOpen) return;
    const o = candidate?.offerDetails || {};
    setSalary(o.baseSalaryPaisa ? String(o.baseSalaryPaisa / 100) : '');
    setJoining(o.joiningDate ? new Date(o.joiningDate).toISOString().slice(0, 10) : '');
    setProbation(o.probationMonths ?? 3);
    setAllowances((o.allowances || []).map((a) => ({ name: a.name, amount: String((a.amountPaisa || 0) / 100) })));
    setError('');
  }, [isOpen, candidate?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cleanAllowances = allowances
    .filter((a) => a.name.trim() && Number(a.amount) > 0)
    .map((a) => ({ name: a.name.trim(), amountPaisa: toPaisa(a.amount) }));
  const gross = toPaisa(salary) + cleanAllowances.reduce((s, a) => s + a.amountPaisa, 0);
  const range = salaryRange(candidate?.jobId);
  const reissue = candidate?.offerDetails?.status === 'Issued';

  const validate = () => {
    if (!(Number(salary) > 0)) return 'Enter the monthly basic salary.';
    if (!joining) return 'Choose the joining date.';
    if (joining < today()) return 'The joining date has passed. Choose today or later.';
    return '';
  };

  const submit = async (e) => {
    e.preventDefault();
    const problem = validate();
    if (problem) return setError(problem);
    try {
      const res = await issueOfferLetter({
        candidateId: candidate._id,
        baseSalaryPaisa: toPaisa(salary),
        joiningDate: joining,
        probationMonths: Number(probation),
        allowances: cleanAllowances
      }).unwrap();
      emailToast(`Offer ${reissue ? 'reissued' : 'issued'}.`, res?.data?.emailStatus, candidate.name);
      onClose();
    } catch (err) {
      setError(err?.data?.message || 'Could not issue the offer.');
    }
  };

  const preview = () => {
    const problem = validate();
    if (problem) return setError(problem);
    openPdf({ candidateId: candidate._id, preview: 'true', salaryPkr: Number(salary), joiningDate: joining, probation: Number(probation) });
  };

  return (
    <Dialog
      open={isOpen && Boolean(candidate)}
      onClose={onClose}
      busy={isLoading}
      icon={FileSignature}
      title={reissue ? 'Revise the offer' : 'Make an offer'}
      subtitle={`${candidate?.name} · ${candidate?.jobId?.title || ''}`}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className={cn(btn.ghost, 'mr-auto')} onClick={preview} disabled={previewing}>
            <Eye className="h-4 w-4" /> {previewing ? 'Opening…' : 'Preview letter'}
          </button>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="offer-form" className={btn.primary} disabled={isLoading}>
            {isLoading ? 'Issuing…' : reissue ? 'Reissue offer' : 'Issue offer'}
          </button>
        </>
      }
    >
      <form id="offer-form" onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Monthly basic salary (PKR)" htmlFor="offer-salary" hint={range ? `Opening's range: ${range}` : undefined}>
            <input id="offer-salary" type="number" min="1" step="1" inputMode="numeric" className={inputCls} value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="150000" />
          </Field>
          <Field label="Joining date" htmlFor="offer-join">
            <input id="offer-join" type="date" min={today()} className={inputCls} value={joining} onChange={(e) => setJoining(e.target.value)} />
          </Field>
        </div>

        <Field label="Probation">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Probation in months">
            {[0, 3, 6, 12].map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={Number(probation) === m}
                onClick={() => setProbation(m)}
                className={cn('h-8 rounded-full border px-3 text-xs font-semibold cursor-pointer', Number(probation) === m ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/15 dark:text-emerald-200' : 'border-slate-200 text-slate-600 dark:border-[#1A3125] dark:text-slate-300')}
              >
                {m === 0 ? 'None' : `${m} months`}
              </button>
            ))}
          </div>
        </Field>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Monthly allowances <span className="font-normal text-slate-400">(optional)</span></span>
            <button type="button" className={btn.ghost} onClick={() => setAllowances((a) => [...a, { name: '', amount: '' }])}>
              <Plus className="h-3.5 w-3.5" /> Add allowance
            </button>
          </div>
          {allowances.length === 0 ? (
            <p className="text-xs text-slate-400">House rent, medical and conveyance are matched to the payroll fields when the candidate is hired.</p>
          ) : (
            <ul className="space-y-2">
              {allowances.map((a, i) => (
                <li key={i} className="flex gap-2">
                  <input aria-label={`Allowance ${i + 1} name`} className={inputCls} placeholder="House rent" value={a.name} onChange={(e) => setAllowances((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Allowance ${i + 1} amount in PKR`} type="number" min="0" className={cn(inputCls, 'w-36')} placeholder="PKR" value={a.amount} onChange={(e) => setAllowances((all) => all.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                  <button type="button" aria-label={`Remove allowance ${i + 1}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 cursor-pointer" onClick={() => setAllowances((all) => all.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-baseline justify-between rounded-lg bg-emerald-50/70 px-4 py-3 dark:bg-[#00C471]/10">
          <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">Monthly gross</span>
          <span className="text-lg font-bold tabular-nums text-emerald-900 dark:text-emerald-100">{rupees(gross)}</span>
        </div>
      </form>
    </Dialog>
  );
};

export default OfferLetterModal;
