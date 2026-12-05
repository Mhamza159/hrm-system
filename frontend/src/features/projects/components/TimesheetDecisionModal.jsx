/**
 * @file TimesheetDecisionModal.jsx
 * @description Review one submitted entry: approve it, or reject it with a reason the employee sees.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.4)
 */

import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useDecideTimesheetMutation } from '../projectsApi.js';
import { Dialog, Field, Choice, Avatar, btn, textareaCls } from '../../../components/common/kit.jsx';
import { Chip, useProjectAccess } from './projectParts.jsx';
import { ENTRY_STATUS, dayName, dayNum } from './timesheetParts.jsx';

export const TimesheetDecisionModal = ({ isOpen, onClose, timesheet = null }) => {
  const { canApproveTime } = useProjectAccess();
  const [decideTimesheet, { isLoading }] = useDecideTimesheetMutation();
  const [decision, setDecision] = useState('approved');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDecision('approved');
      setReason('');
    }
  }, [isOpen, timesheet?._id]);

  const t = timesheet;
  // Only submitted entries are waiting on a decision, and only approvers make one
  const decidable = canApproveTime && t?.status === 'submitted';
  const reasonError = decision === 'rejected' && reason.trim().length < 3 ? 'Tell the employee what to fix (at least 3 characters).' : null;

  const submit = async () => {
    if (!decidable || reasonError) return;
    try {
      await decideTimesheet({ id: t._id, decision, rejectionReason: decision === 'rejected' ? reason.trim() : undefined }).unwrap();
      toast.success(decision === 'approved' ? `Approved ${t.hours}h` : 'Entry returned to the employee');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the decision. Try again.');
    }
  };

  const emp = t?.employeeId || {};
  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen && !!t}
      onClose={onClose}
      busy={isLoading}
      icon={Clock}
      title="Review time entry"
      subtitle={t && <span className="inline-flex items-center gap-2">{dayName(t.date)} {dayNum(t.date)} <Chip meta={ENTRY_STATUS[t.status]} /></span>}
      footer={
        decidable ? (
          <>
            <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
              Cancel
            </button>
            <button type="button" className={decision === 'approved' ? btn.primary : btn.danger} onClick={submit} disabled={isLoading || !!reasonError}>
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              {decision === 'approved' ? `Approve ${t?.hours}h` : 'Reject entry'}
            </button>
          </>
        ) : (
          <button type="button" className={btn.quiet} onClick={onClose}>
            Close
          </button>
        )
      }
    >
      {t && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={emp.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{emp.name || 'Employee'}</p>
              <p className="truncate font-mono text-[11px] text-slate-500">{emp.employeeCode || '—'}{emp.email ? ` · ${emp.email}` : ''}</p>
            </div>
            <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{t.hours}h</span>
          </div>
          <dl className="grid grid-cols-[6.5rem_1fr] gap-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-[#0A110D]">
            <dt className="text-slate-500">Project</dt>
            <dd className="text-slate-900 dark:text-white">{t.projectId?.code} · {t.projectId?.name}</dd>
            <dt className="text-slate-500">Task</dt>
            <dd className="text-slate-900 dark:text-white">{t.taskId ? `${t.taskId.taskCode ? `${t.taskId.taskCode} · ` : ''}${t.taskId.title}` : 'No task'}</dd>
            <dt className="text-slate-500">Billing</dt>
            <dd className="text-slate-900 dark:text-white">{t.isBillable ? 'Billable' : 'Non-billable'}</dd>
            <dt className="text-slate-500">Work done</dt>
            <dd className="whitespace-pre-wrap text-slate-900 dark:text-white">{t.taskDescription}</dd>
          </dl>
          {decidable && (
            <>
              <Choice
                name="ts-decision"
                value={decision}
                onChange={setDecision}
                options={[
                  { value: 'approved', label: 'Approve', description: 'Locks the hours and counts them on the task', icon: CheckCircle2 },
                  { value: 'rejected', label: 'Reject', description: 'Returns it to the employee to fix', icon: XCircle }
                ]}
              />
              {decision === 'rejected' && (
                <Field label="Reason" htmlFor="ts-reason" error={reason && reasonError} hint="The employee sees this next to the entry.">
                  <textarea id="ts-reason" rows={3} maxLength={500} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Split this across the two tasks you worked on" />
                </Field>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
};
