/**
 * @file TimesheetDecisionModal.jsx
 * @description Enterprise modal for managers to review, approve, or reject subordinate timesheet submissions with mandatory reason.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.4)
 * - Design System: Elvara Emerald Craft (#00C471, centered rounded-3xl, z-[100])
 */

import React, { useState } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Briefcase,
  User,
  Loader2,
  CheckSquare,
  Building2,
  Calendar
} from 'lucide-react';
import { useDecideTimesheetMutation } from '../projectsApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { toast } from 'sonner';

export const TimesheetDecisionModal = ({ isOpen, onClose, timesheet = null }) => {
  const [decideTimesheet, { isLoading }] = useDecideTimesheetMutation();
  const [decision, setDecision] = useState('approved');
  const [rejectionReason, setRejectionReason] = useState('');

  useModalDismiss(isOpen, onClose);

  if (!isOpen || !timesheet) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (decision === 'rejected' && (!rejectionReason.trim() || rejectionReason.trim().length < 3)) {
      toast.error('Please enter a rejection reason (minimum 3 characters)');
      return;
    }

    try {
      await decideTimesheet({
        id: timesheet._id,
        decision,
        rejectionReason: decision === 'rejected' ? rejectionReason.trim() : undefined
      }).unwrap();

      toast.success(`Timesheet entry successfully ${decision}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || `Failed to ${decision} timesheet`);
    }
  };

  const employeeName = timesheet.employeeId?.name || 'Staff Member';
  const employeeCode = timesheet.employeeId?.employeeId || timesheet.employeeId?.code || 'EMP';
  const avatarUrl = timesheet.employeeId?.avatar || timesheet.employeeId?.userId?.avatar;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Review Timesheet Submission
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                Log Date: {new Date(timesheet.date).toISOString().slice(0, 10)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Details */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Employee Spotlight Card */}
          <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PersonAvatar name={employeeName} src={avatarUrl} size="md" />
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate block">
                  {employeeName}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {employeeCode} · {timesheet.employeeId?.email || ''}
                </span>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
              {timesheet.hours} Hours
            </span>
          </div>

          {/* Project & Task Meta */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <Briefcase className="h-3.5 w-3.5 text-emerald-500" /> Project:
              </span>
              <span className="font-bold text-slate-900 dark:text-white font-mono text-xs">
                [{timesheet.projectId?.code}] {timesheet.projectId?.name}
              </span>
            </div>

            {timesheet.taskId && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                  <CheckSquare className="h-3.5 w-3.5 text-emerald-500" /> Linked Task:
                </span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-xs">
                  {timesheet.taskId?.code ? `[${timesheet.taskId?.code}] ` : ''}{timesheet.taskId?.title || 'Assigned Task'}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                <Calendar className="h-3.5 w-3.5 text-emerald-500" /> Classification:
              </span>
              <span className={`font-semibold ${timesheet.isBillable ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                {timesheet.isBillable ? 'Billable Client Time' : 'Non-Billable Internal'}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-slate-400 block mb-1 text-[11px] font-bold uppercase tracking-wider">
                Work Activity Description:
              </span>
              <p className="text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-xs leading-relaxed whitespace-pre-wrap">
                {timesheet.taskDescription}
              </p>
            </div>
          </div>

          {/* Decision Action Toggle */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Manager Decision *
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDecision('approved')}
                className={`flex items-center justify-center gap-2 p-3 rounded-2xl border text-xs font-bold transition cursor-pointer ${
                  decision === 'approved'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve & Lock Hours
              </button>

              <button
                type="button"
                onClick={() => setDecision('rejected')}
                className={`flex items-center justify-center gap-2 p-3 rounded-2xl border text-xs font-bold transition cursor-pointer ${
                  decision === 'rejected'
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 ring-2 ring-rose-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 text-slate-500 hover:bg-slate-50'
                }`}
              >
                <XCircle className="h-4 w-4" />
                Reject & Request Revisions
              </button>
            </div>
          </div>

          {/* Mandatory Rejection Reason */}
          {decision === 'rejected' && (
            <div className="space-y-1.5 animate-in fade-in duration-150">
              <label className="block text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5" />
                Mandatory Rejection Comment *
              </label>
              <textarea
                required
                rows={3}
                placeholder="Explain what needs revision or why hours were declined..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full p-3 text-xs rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50/30 dark:bg-rose-950/20 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className={`flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-xl text-white shadow-xs transition cursor-pointer disabled:opacity-50 ${
                decision === 'approved' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm {decision === 'approved' ? 'Approval' : 'Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
