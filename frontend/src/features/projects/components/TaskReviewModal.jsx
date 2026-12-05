/**
 * @file TaskReviewModal.jsx
 * @description Review a task that is in review: read the submission, check the checklist and past
 * review rounds, then approve, request changes or reject. The decision form appears only when
 * useProjectAccess().canReview(task) is true (reviewer or task manager, never an assignee).
 */

import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, RotateCcw, AlertTriangle, FileText, CheckSquare, History, Clock, ExternalLink, Loader2, Info, Ban, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useDecideTaskReviewMutation } from '../tasksApi.js';
import { formatDate } from '../../../lib/formatters.js';
import { Avatar, Choice, Dialog, Field, Progress, btn, textareaCls } from '../../../components/common/kit.jsx';
import { Chip, TASK_PRIORITY, TASK_STATUS, useProjectAccess, tabBarCls, tabCls } from './projectParts.jsx';

const DECISION_META = {
  approved: { label: 'Approved', tone: 'emerald', icon: CheckCircle2 },
  changes_requested: { label: 'Changes requested', tone: 'amber', icon: RotateCcw },
  rejected: { label: 'Rejected', tone: 'rose', icon: Ban },
  resubmitted: { label: 'Submitted for review', tone: 'blue', icon: Clock }
};

/** Past review rounds, newest first. Also used by the task detail view. */
export function ReviewHistory({ history = [] }) {
  if (!history.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-[#1A3125]">
        <History className="mx-auto mb-2 h-7 w-7 text-slate-300 dark:text-slate-600" />
        <p className="text-xs text-slate-500 dark:text-slate-400">No review rounds yet. Decisions will be listed here once the task is reviewed.</p>
      </div>
    );
  }
  return (
    <ol className="relative space-y-3 pl-7 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-slate-200 dark:before:bg-[#1A3125]">
      {[...history].reverse().map((rev, idx) => {
        const meta = DECISION_META[rev.decision] || DECISION_META.resubmitted;
        const Icon = meta.icon;
        return (
          <li key={rev._id || idx} className="relative">
            <span className="absolute -left-7 top-2.5 grid h-6 w-6 place-items-center rounded-full bg-white ring-1 ring-slate-200 dark:bg-[#111D17] dark:ring-[#1A3125]">
              <Icon className="h-3 w-3 text-slate-500 dark:text-slate-400" />
            </span>
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-[#1A3125] dark:bg-[#111D17]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Chip meta={meta} />
                  by <strong className="text-slate-700 dark:text-slate-200">{rev.reviewerId?.name || 'Reviewer'}</strong>
                </span>
                <span className="text-[11px] text-slate-400">{formatDate(rev.createdAt, 'dateTime')}</span>
              </div>
              {rev.notes && <p className="whitespace-pre-wrap border-l-2 border-slate-200 pl-2 text-xs text-slate-600 dark:border-[#1A3125] dark:text-slate-300">{rev.notes}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const DECISIONS = [
  { value: 'approve', label: 'Approve', description: 'Work is accepted and the task is marked done.', icon: CheckCircle2 },
  { value: 'changes_requested', label: 'Request changes', description: 'Send it back to in progress with your feedback.', icon: RotateCcw },
  { value: 'reject', label: 'Reject', description: 'The work is not acceptable. Explain why.', icon: Ban }
];

const TABS = [
  { id: 'submission', label: 'Submission', icon: FileText },
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'history', label: 'Review history', icon: History }
];

export const TaskReviewModal = ({ isOpen, onClose, task, onOpenDetails }) => {
  const access = useProjectAccess();
  const [decideReview, { isLoading: isSubmitting }] = useDecideTaskReviewMutation();
  const [decision, setDecision] = useState('approve');
  const [notes, setNotes] = useState('');
  const [activeTab, setActiveTab] = useState('submission');

  const canDecide = access.canReview(task);
  const subtasks = task?.subtasks || [];
  const done = subtasks.filter((s) => s.isCompleted).length;
  const notesRequired = decision !== 'approve';

  const close = () => {
    setNotes('');
    setDecision('approve');
    setActiveTab('submission');
    onClose();
  };

  const handleSubmit = async () => {
    if (notesRequired && !notes.trim()) {
      toast.error(decision === 'reject' ? 'Add a reason for rejecting this task.' : 'Describe what needs to change before it can be approved.');
      return;
    }
    try {
      await decideReview({ id: task._id, decision, notes: notes.trim() }).unwrap();
      toast.success(decision === 'approve' ? `Approved: ${task.title}` : decision === 'changes_requested' ? `Sent back for changes: ${task.title}` : `Rejected: ${task.title}`);
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save your review. Try again.');
    }
  };

  const notAllowedReason = !task
    ? ''
    : task.status !== 'in_review'
      ? `This task is ${TASK_STATUS[task.status]?.label.toLowerCase() || task.status}, so there is nothing to review right now.`
      : access.isAssignee(task)
        ? 'You are assigned to this task, so someone else has to review it.'
        : 'Only the task reviewer or someone who manages tasks can review it.';

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={Boolean(isOpen && task)}
      onClose={close}
      busy={isSubmitting}
     
     
      icon={ShieldCheck}
      title={task ? `Review: ${task.title}` : 'Review'}
      subtitle={
        task && (
          <span className="flex flex-wrap items-center gap-1.5">
            {task.taskCode && <span className="font-mono">{task.taskCode}</span>}
            <Chip meta={TASK_STATUS[task.status]} />
            {task.priority && <Chip meta={TASK_PRIORITY[task.priority]} />}
            {task.projectId?.name && <span>· {task.projectId.name}</span>}
          </span>
        )
      }
      footer={
        task && (
          <>
            {onOpenDetails && (
              <button
                type="button"
                onClick={() => {
                  close();
                  onOpenDetails(task._id);
                }}
                className={`${btn.ghost} me-auto`}
              >
                Open task <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
            <button type="button" onClick={close} disabled={isSubmitting} className={btn.quiet}>
              {canDecide ? 'Cancel' : 'Close'}
            </button>
            {canDecide && (
              <button type="button" onClick={handleSubmit} disabled={isSubmitting || (notesRequired && !notes.trim())} className={decision === 'approve' ? btn.primary : btn.danger}>
                {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {decision === 'approve' ? 'Approve task' : decision === 'changes_requested' ? 'Send back for changes' : 'Reject task'}
              </button>
            )}
          </>
        )
      }
    >
      {task && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-[#0A110D]">
            <span className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Avatar name={task.submittedBy?.name || 'Assignee'} src={task.submittedBy?.avatar} size="sm" />
              <span>
                Submitted by <strong className="text-slate-800 dark:text-slate-100">{task.submittedBy?.name || 'an assignee'}</strong>
                {task.submittedAt && <> · {formatDate(task.submittedAt, 'relative')}</>}
              </span>
            </span>
            {subtasks.length > 0 && (
              <span className="flex w-48 items-center gap-2 text-slate-500 dark:text-slate-400">
                <Progress value={(done / subtasks.length) * 100} label="Checklist progress" />
                <span className="shrink-0 tabular-nums">
                  {done}/{subtasks.length}
                </span>
              </span>
            )}
          </div>

          <div role="tablist" className={tabBarCls}>
            {TABS.map((t) => {
              const Icon = t.icon;
              const on = activeTab === t.id;
              const count = t.id === 'checklist' ? subtasks.length : t.id === 'history' ? task.reviewHistory?.length || 0 : null;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setActiveTab(t.id)}
                  className={tabCls(on)}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                  {count != null && <span className="rounded-full bg-black/10 px-1.5 text-[10px] tabular-nums dark:bg-white/10">{count}</span>}
                </button>
              );
            })}
          </div>

          {activeTab === 'submission' && (
            <div className="space-y-3">
              <section className="space-y-1.5 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">Submission notes</h4>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {task.submissionNotes || task.approvalNotes || <span className="italic text-slate-400">No notes were added. Check the description and checklist.</span>}
                </p>
              </section>
              <section className="space-y-1.5 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">Description</h4>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">{task.description || <span className="italic text-slate-400">No description.</span>}</p>
              </section>
              {task.milestoneId?.name && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Milestone: <strong className="text-slate-700 dark:text-slate-200">{task.milestoneId.name}</strong>
                </p>
              )}
            </div>
          )}

          {activeTab === 'checklist' &&
            (subtasks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">This task has no checklist.</p>
            ) : (
              <div className="space-y-2">
                {done < subtasks.length && (
                  <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    {subtasks.length - done} checklist item{subtasks.length - done > 1 ? 's are' : ' is'} still open. Check them before approving.
                  </p>
                )}
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                  {subtasks.map((st, i) => (
                    <li key={st._id || i} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
                      <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${st.isCompleted ? 'border-[#00C471] bg-[#00C471] text-white' : 'border-slate-300 dark:border-[#24402F]'}`}>
                        {st.isCompleted && <Check className="h-3 w-3" />}
                      </span>
                      <span className={st.isCompleted ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}>{st.title}</span>
                      {st.assigneeId?.name && <span className="ms-auto text-xs text-slate-400">{st.assigneeId.name}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}

          {activeTab === 'history' && <ReviewHistory history={task.reviewHistory} />}

          {canDecide ? (
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-[#1A3125]">
              <Choice name="review-decision" value={decision} onChange={setDecision} options={DECISIONS} columns={3} />
              <Field label={notesRequired ? 'Feedback for the assignee' : 'Note'} optional={!notesRequired} htmlFor="review-notes" hint={`${notes.length}/2000`}>
                <textarea
                  id="review-notes"
                  rows={3}
                  maxLength={2000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={decision === 'approve' ? 'Anything worth noting about the work' : decision === 'changes_requested' ? 'What needs to change before you can approve it' : 'Why the work is rejected'}
                  className={textareaCls}
                />
              </Field>
            </div>
          ) : (
            <p className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              {notAllowedReason}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
};
