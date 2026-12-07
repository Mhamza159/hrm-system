/**
 * @file LeaveCancellationModal.jsx
 * @description Dedicated Confirmation Modal for Cancelling Approved/Pending Leave Requests.
 * 
 * SPECIFICATION & THEME:
 * - Module: M6 Leave & Holidays (Spec 34 / Rows 6.7, 6.8)
 * - Theme: ELVARA Emerald & Forest Design System (100% Light & Dark Mode Compatible)
 */

import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, Calendar, Clock, Loader2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';

export function LeaveCancellationModal({
  isOpen,
  onClose,
  leave,
  onConfirm,
  isLoading = false
}) {
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');

  const handleClose = () => {
    setReason('');
    setValidationError('');
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !isLoading) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading]);

  if (!isOpen || !leave) return null;

  const leaveTypeName = leave.leaveType?.name || leave.leaveTypeId?.name || 'Annual Leave';
  const startDateStr = leave.startDate
    ? new Date(leave.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '';
  const endDateStr = leave.endDate
    ? new Date(leave.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '';
  const days = leave.days || leave.totalDays || 1;
  const isApproved = leave.status === 'approved';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim() || reason.trim().length < 5) {
      setValidationError('Please enter a cancellation reason (minimum 5 characters).');
      return;
    }
    setValidationError('');
    onConfirm(reason.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-leave-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-slate-900 dark:text-slate-100 flex flex-col gap-5 animate-in zoom-in-95 duration-200 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="cancel-leave-title" className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {isApproved ? 'Cancel Approved Leave' : 'Cancel Leave Request'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Confirm revocation of your scheduled time-off
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isLoading}
            onClick={handleClose}
            className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#13221B] transition-colors disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Leave Summary Details Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Leave Type</span>
            <span className="text-xs font-bold text-slate-900 dark:text-white px-2.5 py-0.5 rounded-full bg-slate-200/60 dark:bg-slate-700/60">
              {leaveTypeName}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Schedule
            </span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {startDateStr} {startDateStr !== endDateStr ? `– ${endDateStr}` : ''}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Duration & Status
            </span>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-white">{days} day(s)</span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider',
                  isApproved
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                )}
              >
                {leave.status}
              </span>
            </div>
          </div>
        </div>

        {/* Notice Info Callout */}
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isApproved
              ? 'Cancelling an approved leave will automatically credit your leave quota back and remove scheduled leave entries from the attendance register. Your supervisor will be notified.'
              : 'Cancelling this pending request will release your reserved days back into your available balance.'}
          </p>
        </div>

        {/* Reason Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="cancel-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Cancellation Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="cancel-reason"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError) setValidationError('');
              }}
              placeholder="Please provide a brief reason for cancelling this leave (required for HR audit trail)..."
              disabled={isLoading}
              className="w-full bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-rose-500/50 resize-none disabled:opacity-50"
              autoFocus
            />
            {validationError && (
              <p className="mt-1 text-[11px] font-medium text-rose-500">{validationError}</p>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={handleClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#13221B] rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            >
              Keep Leave
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Cancelling...</span>
                </>
              ) : (
                <span>Confirm Cancellation</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default LeaveCancellationModal;
