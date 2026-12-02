/**
 * @file RequisitionDetailModal.jsx
 * @description One headcount request: what is asked, by whom and why, and the decision. The
 * approve/decline controls appear for holders of recruitment.requisition.decide while it is pending.
 */

import React, { useEffect, useState } from 'react';
import { FileCheck, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { Dialog, Field, Avatar, btn, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { rupees, fmtDate } from './recruitmentParts.jsx';

export const REQ_STATUS = {
  Pending_Approval: { label: 'Waiting for approval', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' },
  Approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200' },
  Rejected: { label: 'Declined', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200' },
  Draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300' }
};

export const RequisitionDetailModal = ({ isOpen, onClose, requisition: r, canDecide, onDecision, isDeciding, onOpenJob }) => {
  const [action, setAction] = useState(null); // approved | rejected
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (isOpen) {
      setAction(null);
      setRemarks('');
      setError('');
    }
  }, [isOpen, r?._id]);

  const pending = r?.status === 'Pending_Approval';
  const status = REQ_STATUS[r?.status] || REQ_STATUS.Draft;

  const submit = async () => {
    if (action === 'rejected' && remarks.trim().length < 3) return setError('Say why it is declined, so the requester knows.');
    const ok = await onDecision({ id: r._id, decision: action, remarks: remarks.trim() });
    if (ok !== false) onClose();
  };

  return (
    <Dialog
      open={isOpen && Boolean(r)}
      onClose={onClose}
      busy={isDeciding}
      icon={FileCheck}
      title={r?.designationId?.title || 'Headcount request'}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', status.cls)}>{status.label}</span>
          <span>{r?.departmentId?.name} · sent {fmtDate(r?.createdAt)}</span>
        </span>
      }
      width="max-w-2xl"
      footer={
        pending && canDecide ? (
          action ? (
            <>
              <button type="button" className={btn.quiet} onClick={() => setAction(null)} disabled={isDeciding}>Back</button>
              <button type="button" className={action === 'approved' ? btn.primary : btn.danger} onClick={submit} disabled={isDeciding}>
                {isDeciding ? 'Saving…' : action === 'approved' ? 'Approve and draft the opening' : 'Decline request'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className={cn(btn.quiet, 'text-rose-600 dark:text-rose-300')} onClick={() => setAction('rejected')}>
                <XCircle className="h-4 w-4" /> Decline
              </button>
              <button type="button" className={btn.primary} onClick={() => setAction('approved')}>
                <CheckCircle2 className="h-4 w-4" /> Approve
              </button>
            </>
          )
        ) : r?.jobId && onOpenJob ? (
          <button type="button" className={btn.quiet} onClick={() => onOpenJob(r.jobId)}>
            Open the opening <ArrowRight className="h-4 w-4" />
          </button>
        ) : null
      }
    >
      {r && (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['People needed', r.openingsCount],
              ['Type', r.employmentType],
              ['Experience', `${r.minExperienceYears || 0}+ years`],
              ['Salary band', `${rupees(r.minSalaryPaisa)} – ${Math.round((r.maxSalaryPaisa || 0) / 100).toLocaleString('en-PK')}`]
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="mt-0.5 text-[13px] font-semibold tabular-nums text-slate-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>

          <section>
            <h3 className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">Why it is needed</h3>
            <p className="whitespace-pre-line text-sm text-slate-700 dark:text-slate-200">{r.justification}</p>
          </section>

          {r.requiredSkills?.length > 0 && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Skills asked for</h3>
              <ul className="flex flex-wrap gap-1.5">
                {r.requiredSkills.map((s) => (
                  <li key={s} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-[#1A3125] dark:text-slate-200">{s}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-[#1A3125]">
            <Avatar name={r.requestedBy?.name} size="sm" />
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">{r.requestedBy?.name || 'Unknown'}</p>
              <p className="text-slate-500">{[r.requestedBy?.designationId?.title, r.requestedBy?.employeeCode].filter(Boolean).join(' · ')}</p>
            </div>
          </section>

          {!pending && (
            <section className={cn('rounded-lg px-3 py-2.5 text-xs', status.cls)}>
              <p className="font-semibold">{status.label} on {fmtDate(r.decidedAt)}</p>
              {r.decisionRemarks && <p className="mt-0.5">{r.decisionRemarks}</p>}
              {r.jobId?.title && <p className="mt-0.5">Opening: {r.jobId.title} ({r.jobId.status})</p>}
            </section>
          )}

          {action && (
            <Field label={action === 'approved' ? 'Note for the requester' : 'Reason for declining'} htmlFor="req-remarks" optional={action === 'approved'} error={error}>
              <textarea id="req-remarks" rows={3} className={textareaCls} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </Field>
          )}
          {action === 'approved' && (
            <p className="text-xs text-slate-500">A draft opening is created with this title, band and skills. Review its description before publishing.</p>
          )}
        </div>
      )}
    </Dialog>
  );
};

export default RequisitionDetailModal;
