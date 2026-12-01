/**
 * @file LeaveDetailParts.jsx
 * @description Shared pieces of a leave application, used by the approver's decision modal and
 * the applicant's own detail modal: the leave window, the applicant's message and the approval steps.
 */

import React from 'react';
import { Check, X, Clock, Ban, ArrowRight, Paperclip, UserCheck } from 'lucide-react';
import { openSecureFile } from '../../../utils/fileHelper.js';

const dateOnly = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`) : null);
const fmt = (d, opts) => (d ? d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts }) : '—');
export const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

const DayTile = ({ date, caption }) => (
  <div className="flex items-center gap-3 min-w-0">
    <div className="w-14 shrink-0 overflow-hidden rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-center">
      <div className="bg-[#00C471] py-0.5 text-[10px] font-semibold text-white">{fmt(date, { month: 'short' })}</div>
      <div className="py-1 text-xl font-bold leading-tight text-slate-900 dark:text-white tabular-nums">{fmt(date, { day: 'numeric' })}</div>
    </div>
    <div className="min-w-0">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{caption}</p>
      <p className="text-sm font-semibold text-slate-900 dark:text-white">{fmt(date, { weekday: 'long' })}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{fmt(date, { year: 'numeric' })}</p>
    </div>
  </div>
);

/** The leave dates — the first thing an approver checks. */
export function LeaveWindow({ leave }) {
  const start = dateOnly(leave.startDate);
  const end = dateOnly(leave.endDate);
  const single = leave.startDate?.slice(0, 10) === leave.endDate?.slice(0, 10);
  const half = leave.halfDay && leave.halfDay !== 'none' ? (leave.halfDay === 'first_half' ? 'First half' : 'Second half') : null;

  return (
    <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex flex-1 flex-wrap items-center gap-4">
          <DayTile date={start} caption={single ? 'On' : 'From'} />
          {!single && (
            <>
              <ArrowRight className="hidden sm:block w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <DayTile date={end} caption="To" />
            </>
          )}
        </div>
        <div className="sm:text-right sm:border-l sm:border-emerald-200/80 dark:sm:border-emerald-900/60 sm:pl-4">
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {leave.days} <span className="text-sm font-semibold">day{leave.days === 1 ? '' : 's'}</span>
          </p>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{leave.leaveTypeId?.name || 'Leave'}{half ? ` · ${half}` : ''}</p>
          {leave.createdAt && <p className="text-[11px] text-slate-500 dark:text-slate-400">Applied {formatDateTime(leave.createdAt)}</p>}
        </div>
      </div>
    </div>
  );
}

/** The applicant's message exactly as they wrote it (line breaks and spacing preserved). */
export function ApplicantMessage({ leave, title = 'Message from applicant' }) {
  return (
    <section>
      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{title}</h4>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        {leave.reason ? (
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">{leave.reason}</p>
        ) : (
          <p className="text-xs text-slate-400">No message was added.</p>
        )}
        {leave.attachmentUrl && (
          <button
            type="button"
            onClick={() => openSecureFile(leave.attachmentUrl)}
            className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5 text-emerald-600" /> View attachment
          </button>
        )}
      </div>
    </section>
  );
}

const STEP_STYLE = {
  approved: { icon: Check, dot: 'bg-[#00C471] text-white', label: 'Approved', text: 'text-emerald-700 dark:text-emerald-400' },
  rejected: { icon: X, dot: 'bg-rose-500 text-white', label: 'Rejected', text: 'text-rose-600 dark:text-rose-400' },
  current: { icon: Clock, dot: 'bg-amber-500 text-white', label: 'Waiting for decision', text: 'text-amber-600 dark:text-amber-400' },
  waiting: { icon: Clock, dot: 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300', label: 'Not reached yet', text: 'text-slate-400' },
  skipped: { icon: Ban, dot: 'bg-slate-200 text-slate-400 dark:bg-slate-700', label: 'Not needed', text: 'text-slate-400' }
};

/** Approval steps in order, each with who decided, when, and their remarks. */
export function ApprovalSteps({ leave }) {
  const chain = [...(leave.approvalChain || [])].sort((a, b) => a.step - b.step);
  const currentStep = chain.find((s) => s.status === 'pending');
  const ended = leave.status !== 'pending';

  return (
    <section>
      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Approval steps</h4>
      <ol className="relative space-y-3 pl-9 before:absolute before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
        {chain.map((s) => {
          const state =
            s.status === 'approved' ? 'approved'
              : s.status === 'rejected' ? 'rejected'
              : ended ? 'skipped'
              : s === currentStep ? 'current'
              : 'waiting';
          const st = STEP_STYLE[state];
          const Icon = st.icon;
          return (
            <li key={s.step} className="relative">
              <span className={`absolute -left-9 top-0.5 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${st.dot}`}>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Step {s.step}: {s.approverRole}
                </p>
                <span className={`text-[11px] font-semibold ${st.text}`}>{st.label}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {s.approverId?.name ? s.approverId.name : state === 'current' || state === 'waiting' ? `Any ${s.approverRole}` : ''}
                {s.decisionAt ? ` · ${formatDateTime(s.decisionAt)}` : ''}
                {s.delegatedFrom?.name && (
                  <span className="inline-flex items-center gap-1 ml-1"><UserCheck className="w-3 h-3" /> on behalf of {s.delegatedFrom.name}</span>
                )}
              </p>
              {s.decisionReason && (
                <p className="mt-1.5 whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                  {s.decisionReason}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {leave.status === 'cancelled' && leave.cancellationReason && (
        <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          Cancelled: {leave.cancellationReason}
        </p>
      )}
    </section>
  );
}
