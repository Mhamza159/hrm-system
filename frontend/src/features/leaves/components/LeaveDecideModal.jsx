/**
 * @file LeaveDecideModal.jsx
 * @description Approver's view of one leave application: dates first, the applicant's message
 * as written, approval steps, balance and attendance audit — and the decision, only when the
 * API says this user is the current step's approver (`leave.canDecide`).
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { X, CheckCircle2, XCircle, Lock, CalendarDays } from 'lucide-react';
import { useDecideLeaveMutation, useGetLeaveApplicantAuditQuery } from '../leavesApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { cn } from '../../../lib/utils.js';
import { LeaveWindow, ApplicantMessage, ApprovalSteps, formatDateTime } from './LeaveDetailParts.jsx';

const ATTENDANCE_TILES = [
  { key: 'present', label: 'Present', cls: 'text-emerald-700 dark:text-emerald-400' },
  { key: 'late', label: 'Late', cls: 'text-amber-600 dark:text-amber-400' },
  { key: 'halfDay', label: 'Half day', cls: 'text-purple-600 dark:text-purple-400' },
  { key: 'absent', label: 'Absent', cls: 'text-rose-600 dark:text-rose-400' },
  { key: 'onLeave', label: 'On leave', cls: 'text-sky-600 dark:text-sky-400' }
];

export function LeaveDecideModal({ isOpen, onClose, leave, initialAction = 'approve', onSuccess }) {
  const [action, setAction] = useState(initialAction);
  const [note, setNote] = useState('');
  const [decideLeave, { isLoading }] = useDecideLeaveMutation();
  useModalDismiss(isOpen, onClose);

  const { data: auditResponse, isLoading: isLoadingAudit } = useGetLeaveApplicantAuditQuery(leave?._id, {
    skip: !isOpen || !leave?._id
  });
  const audit = auditResponse?.data;

  useEffect(() => {
    setAction(initialAction);
    setNote('');
  }, [initialAction, leave, isOpen]);

  if (!isOpen || !leave) return null;

  // The audit response carries the authoritative leave (full approval chain, approver names,
  // canDecide). Callers such as the dashboard widget pass a partial object — never decide from that.
  const full = audit?.leave ? { ...leave, ...audit.leave } : leave;
  const applicant = full.employeeId || {};
  const chain = [...(full.approvalChain || [])].sort((a, b) => a.step - b.step);
  const currentStep = chain.find((s) => s.status === 'pending');
  const isFinalStep = currentStep && currentStep.step === chain.length;
  const nextStep = currentStep ? chain.find((s) => s.step === currentStep.step + 1) : null;
  const canDecide = !isLoadingAudit && Boolean(audit) && full.status === 'pending' && full.canDecide === true;
  const stats = audit?.attendanceStats;
  const thisTypeBalance = (audit?.balances || []).find((b) => String(b.leaveTypeId?._id) === String(full.leaveTypeId?._id));
  const available = (b) =>
    b.availableDays ??
    Math.max(0, (b.allocatedDays || 0) + (b.carriedForwardDays || 0) - (b.usedDays || 0) - (b.pendingDays || 0) - (b.encashedDays || 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (action === 'reject' && note.trim().length < 3) {
      toast.error('Add a reason for rejecting (at least 3 characters).');
      return;
    }
    try {
      await decideLeave({ id: full._id, action, reason: note.trim() }).unwrap();
      toast.success(
        action === 'reject'
          ? 'Leave rejected. The applicant has been notified.'
          : isFinalStep
          ? 'Leave approved. Attendance has been updated.'
          : `Approved. Sent to Step ${nextStep?.step}: ${nextStep?.approverRole}.`
      );
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the decision. Please try again.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="leave-review-title" onClick={onClose} className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        {/* Header: who */}
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <PersonAvatar name={applicant.name} src={applicant.avatar} size="xl" />
            <div className="min-w-0">
              <h2 id="leave-review-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
                {applicant.name || 'Employee'}&rsquo;s leave request
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {[applicant.employeeCode, audit?.employee?.designation, audit?.employee?.department].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* When — first */}
          <LeaveWindow leave={full} />

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            <div className="lg:col-span-3 space-y-5">
              <ApplicantMessage leave={full} />
              {isLoadingAudit && !audit ? <p className="text-xs text-slate-400">Loading approval steps…</p> : <ApprovalSteps leave={full} />}
            </div>

            {/* Audit */}
            <aside className="lg:col-span-2 space-y-4">
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">{full.leaveTypeId?.name || 'Leave'} balance</h4>
                {isLoadingAudit ? (
                  <p className="mt-3 text-xs text-slate-400">Loading…</p>
                ) : thisTypeBalance ? (
                  <>
                    <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {available(thisTypeBalance)} <span className="text-sm font-medium text-slate-500">days left</span>
                    </p>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <div><dt>Allocated</dt><dd className="font-semibold text-slate-800 dark:text-slate-200">{thisTypeBalance.allocatedDays || 0}</dd></div>
                      <div><dt>Used</dt><dd className="font-semibold text-slate-800 dark:text-slate-200">{thisTypeBalance.usedDays || 0}</dd></div>
                      <div><dt>Pending</dt><dd className="font-semibold text-slate-800 dark:text-slate-200">{thisTypeBalance.pendingDays || 0}</dd></div>
                    </dl>
                    {(audit?.balances || []).length > 1 && (
                      <ul className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                        {audit.balances
                          .filter((b) => b !== thisTypeBalance)
                          .map((b, i) => (
                            <li key={i} className="flex justify-between text-slate-600 dark:text-slate-300">
                              <span>{b.leaveTypeId?.name || 'Leave'}</span>
                              <span className="tabular-nums">{available(b)} left</span>
                            </li>
                          ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">No balance recorded for this leave type.</p>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="flex items-baseline justify-between">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Attendance, last 30 days</h4>
                  {stats?.attendanceRate != null && <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{stats.attendanceRate}% attended</span>}
                </div>
                {isLoadingAudit ? (
                  <p className="mt-3 text-xs text-slate-400">Loading…</p>
                ) : stats ? (
                  <dl className="mt-3 grid grid-cols-5 gap-1 text-center">
                    {ATTENDANCE_TILES.map((t) => (
                      <div key={t.key}>
                        <dd className={cn('text-lg font-bold tabular-nums', t.cls)}>{stats[t.key] ?? 0}</dd>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">{t.label}</dt>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">No attendance recorded.</p>
                )}
                {audit?.recentLeaves?.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">Recent leave requests</p>
                    <ul className="space-y-1 text-xs">
                      {audit.recentLeaves.slice(0, 4).map((rl) => (
                        <li key={rl._id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                          <span className="truncate">
                            <CalendarDays className="inline w-3 h-3 mr-1 text-slate-400" />
                            {rl.startDate?.slice(0, 10)} · {rl.leaveTypeId?.name || 'Leave'} ({rl.days}d)
                          </span>
                          <span className={cn('capitalize font-semibold', rl.status === 'approved' ? 'text-emerald-600' : rl.status === 'rejected' ? 'text-rose-600' : 'text-amber-600')}>
                            {rl.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            </aside>
          </div>
        </div>

        {/* Decision */}
        <footer className="border-t border-slate-100 dark:border-slate-800 px-6 py-4 bg-slate-50/60 dark:bg-slate-900">
          {canDecide ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex flex-col gap-3">
                <div role="radiogroup" aria-label="Decision" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 sm:w-64 shrink-0 self-start">
                  {[
                    { id: 'approve', label: 'Approve', icon: CheckCircle2, on: 'bg-[#00C471] text-white' },
                    { id: 'reject', label: 'Reject', icon: XCircle, on: 'bg-rose-600 text-white' }
                  ].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={action === o.id}
                      onClick={() => setAction(o.id)}
                      className={cn('h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer', action === o.id ? o.on : 'text-slate-600 dark:text-slate-300 hover:text-slate-900')}
                    >
                      <o.icon className="w-4 h-4" /> {o.label}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="flex items-baseline justify-between mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {action === 'reject' ? 'Reason for rejecting (required)' : 'Note to the applicant (optional)'}
                    <span className="font-normal text-[11px] text-slate-400 tabular-nums">{note.length}/1000</span>
                  </span>
                  <textarea
                    rows={5}
                    maxLength={1000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    required={action === 'reject'}
                    placeholder={action === 'reject' ? 'Explain why. The applicant will see this exactly as written.' : 'The applicant will see this exactly as written.'}
                    className="block w-full min-h-[7rem] max-h-[40vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-y"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  You are deciding Step {currentStep?.step} of {chain.length}
                  {action === 'approve' && nextStep ? `. Next: ${nextStep.approverRole}.` : '.'}
                </p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={onClose} disabled={isLoading} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#13221B] cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className={cn('h-9 px-5 rounded-xl text-xs font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer', action === 'approve' ? 'bg-[#00C471] hover:bg-[#049856]' : 'bg-rose-600 hover:bg-rose-700')}
                  >
                    {isLoading ? 'Saving…' : action === 'reject' ? 'Reject leave' : isFinalStep ? 'Approve leave' : `Approve and send to ${nextStep?.approverRole || 'next step'}`}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Lock className="w-4 h-4 shrink-0 text-slate-400 mt-0.5" />
                {isLoadingAudit && !audit
                  ? 'Loading the latest status…'
                  : full.status === 'pending'
                  ? `View only. This request is waiting for Step ${currentStep?.step}: ${currentStep?.approverRole}. You can act once it reaches your step.`
                  : `This request was ${full.status}${full.decisionBy?.name ? ` by ${full.decisionBy.name}` : ''}${full.decisionAt ? ` on ${formatDateTime(full.decisionAt)}` : ''}.`}
              </p>
              <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#13221B] cursor-pointer self-end sm:self-auto">
                Close
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}

export default LeaveDecideModal;
