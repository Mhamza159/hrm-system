/**
 * @file LeaveDetailModal.jsx
 * @description Applicant's view of their own leave request: dates, their message, and every
 * approval step with who decided it and the remarks they left.
 */

import React from 'react';
import { X } from 'lucide-react';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { LeaveWindow, ApplicantMessage, ApprovalSteps } from './LeaveDetailParts.jsx';

const STATUS_TEXT = {
  pending: { label: 'Waiting for approval', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' },
  rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' }
};

export function LeaveDetailModal({ leave, onClose }) {
  useModalDismiss(Boolean(leave), onClose);
  if (!leave) return null;
  const status = STATUS_TEXT[leave.status] || STATUS_TEXT.pending;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="leave-detail-title" onClick={onClose} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        <header className="flex items-center justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="leave-detail-title" className="text-base font-bold text-slate-900 dark:text-white">Your leave request</h2>
            <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${status.cls}`}>{status.label}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <LeaveWindow leave={leave} />
          <ApplicantMessage leave={leave} title="Your message" />
          <ApprovalSteps leave={leave} />
        </div>
        <footer className="flex justify-end px-6 py-4 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer">
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}

export default LeaveDetailModal;
