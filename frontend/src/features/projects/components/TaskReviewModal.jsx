/**
 * @file TaskReviewModal.jsx
 * @description Enterprise Modal for reviewing tasks in 'in_review' status.
 * Supports evidence inspection, subtask verification, multi-cycle review history,
 * feedback/rework change requests, and RBAC/PBAC gated approval sign-off.
 * 
 * SPECIFICATION & INVARIANTS:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-20)
 * - Design System: Elvara Emerald Craft (#00C471, rounded-3xl, hairline borders, dark/light)
 * - Decoupled Permissions: Reviewer inspection vs Manager sign-off
 * - Self-Approval Protection: Task assignees cannot approve their own submitted work
 */

import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
  AlertTriangle,
  FileText,
  CheckSquare,
  History,
  Clock,
  User,
  ExternalLink,
  ChevronRight,
  Loader2,
  Info,
  Ban
} from 'lucide-react';
import { useDecideTaskReviewMutation } from '../tasksApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { formatDate } from '../../../lib/formatters.js';
import { toast } from 'sonner';

const PRIORITY_BADGES = {
  urgent: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
  high: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  medium: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  low: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
};

const DECISION_META = {
  approved: {
    label: 'Approved',
    badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    icon: CheckCircle2
  },
  changes_requested: {
    label: 'Changes Requested',
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    icon: RotateCcw
  },
  rejected: {
    label: 'Rejected',
    badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    icon: Ban
  },
  resubmitted: {
    label: 'Submitted for Review',
    badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
    icon: Clock
  }
};

export const TaskReviewModal = ({ isOpen, onClose, task, onOpenDetails }) => {
  const { user } = useAuth();
  const { can, isSuperAdmin } = usePermission();
  const [decideReview, { isLoading: isSubmitting }] = useDecideTaskReviewMutation();

  const [decision, setDecision] = useState('approve'); // 'approve' | 'changes_requested' | 'reject'
  const [notes, setNotes] = useState('');
  const [activeTab, setActiveTab] = useState('submission'); // 'submission' | 'subtasks' | 'history'

  const modalRef = useModalDismiss(isOpen, onClose);

  if (!isOpen || !task) return null;

  // Check if current user is an assignee of this task
  const userEmpId = user?.employeeId || user?._id;
  const isAssignee = (task.assigneeIds || []).some((assignee) => {
    const aid = assignee?._id || assignee;
    const uid = assignee?.userId?._id || assignee?.userId;
    return (
      (userEmpId && aid && String(aid) === String(userEmpId)) ||
      (user?._id && uid && String(uid) === String(user._id)) ||
      (user?._id && aid && String(aid) === String(user._id))
    );
  });

  // Authorization check for approving task
  const canManage = can('task.manage') || isSuperAdmin;
  const canApprove = isSuperAdmin || (canManage && !isAssignee);

  // Subtask statistics
  const subtasks = task.subtasks || [];
  const completedSubtasks = subtasks.filter((s) => s.isCompleted);
  const subtasksAllDone = subtasks.length === 0 || completedSubtasks.length === subtasks.length;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if ((decision === 'changes_requested' || decision === 'reject') && !notes.trim()) {
      toast.error(`Please provide review feedback notes explaining your ${decision === 'reject' ? 'rejection' : 'change request'}.`);
      return;
    }

    if (decision === 'approve' && !canApprove) {
      if (isAssignee) {
        toast.error('Self-approval is prohibited. Task assignees cannot approve their own work.');
      } else {
        toast.error('You do not have permission to approve tasks. Project Manager or Admin sign-off is required.');
      }
      return;
    }

    try {
      await decideReview({
        id: task._id,
        decision,
        notes: notes.trim()
      }).unwrap();

      toast.success(
        decision === 'approve'
          ? `Task "${task.title}" approved and completed.`
          : decision === 'changes_requested'
          ? `Changes requested on task "${task.title}". Returned to In Progress.`
          : `Task "${task.title}" has been rejected.`
      );
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to submit review decision');
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        ref={modalRef}
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Pinned Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60">
                  {task.taskCode}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-lg font-medium border bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20">
                  In Review
                </span>
                {task.priority && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-lg font-semibold uppercase tracking-wider border ${
                      PRIORITY_BADGES[task.priority] || PRIORITY_BADGES.medium
                    }`}
                  >
                    {task.priority} Priority
                  </span>
                )}
                {task.projectId?.name && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                    · {task.projectId.name}
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate mt-1" title={task.title}>
                {task.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenDetails && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDetails(task._id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Open full task details"
              >
                <span>Full Details</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Submitter & Meta Summary Strip */}
        <div className="px-6 py-2.5 bg-slate-100/60 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <span className="text-slate-400">Submitted by:</span>
            <div className="flex items-center gap-1.5">
              <PersonAvatar
                name={task.submittedBy?.name || task.reporterId?.name || 'Assignee'}
                src={task.submittedBy?.avatar || task.reporterId?.avatar}
                size="xs"
                className="w-5 h-5 shrink-0"
              />
              <span className="font-semibold text-slate-900 dark:text-white">
                {task.submittedBy?.name || task.reporterId?.name || 'Team Assignee'}
              </span>
            </div>
            {task.submittedAt && (
              <span className="text-slate-400 text-[11px]">
                · {formatDate(task.submittedAt, 'relative')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-slate-400">Subtask Progress:</span>
            <span
              className={`font-semibold px-2 py-0.5 rounded-lg text-[11px] ${
                subtasksAllDone
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }`}
            >
              {completedSubtasks.length} / {subtasks.length} Completed
            </span>
          </div>
        </div>

        {/* Modal Body: Scrollable Tabbed Content + Decision Form */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Navigation Sub-Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            <button
              type="button"
              onClick={() => setActiveTab('submission')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'submission'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Submission Brief & Deliverables</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('subtasks')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'subtasks'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Checklist & Subtasks ({subtasks.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                activeTab === 'history'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Review History ({task.reviewHistory?.length || 0})</span>
            </button>
          </div>

          {/* Tab 1: Submission Brief & Notes */}
          {activeTab === 'submission' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Submission Notes Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-emerald-500" />
                    Submitter Work Notes & Evidence
                  </h4>
                  {task.submittedAt && (
                    <span className="text-[11px] text-slate-400">
                      {formatDate(task.submittedAt, 'dateTime')}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                  {task.submissionNotes || task.approvalNotes || (
                    <span className="italic text-slate-400">
                      No specific submission notes were entered. Refer to task description and checklist evidence.
                    </span>
                  )}
                </p>
              </div>

              {/* Task Description Context */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Task Scope & Acceptance Criteria
                </h4>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                  {task.description || (
                    <span className="italic text-slate-400">No description provided for this task.</span>
                  )}
                </p>
              </div>

              {/* Linked Milestone info */}
              {task.milestoneId && (
                <div className="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                      Target Milestone
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {task.milestoneId.name} ({task.milestoneId.code})
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/60 px-2 py-0.5 rounded-lg">
                    {task.milestoneId.progress || 0}% Progress Rollup
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Checklist & Subtasks Verification */}
          {activeTab === 'subtasks' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {!subtasksAllDone && (
                <div className="p-3.5 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Incomplete Subtasks Notice:</span>
                    <span>
                      {subtasks.length - completedSubtasks.length} subtask(s) remain incomplete. Review each item
                      carefully before approving completion.
                    </span>
                  </div>
                </div>
              )}

              {subtasks.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  <CheckSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No subtasks or checklist items were defined for this task.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {subtasks.map((st, index) => (
                    <div
                      key={st._id || index}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs transition ${
                        st.isCompleted
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-800/40'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border ${
                            st.isCompleted
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                          }`}
                        >
                          {st.isCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                        <span
                          className={`font-medium truncate ${
                            st.isCompleted
                              ? 'text-slate-500 dark:text-slate-400 line-through'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {st.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {st.assigneeId && (
                          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                            <PersonAvatar
                              name={st.assigneeId.name}
                              src={st.assigneeId.avatar}
                              size="xs"
                              className="w-4 h-4 shrink-0"
                            />
                            <span className="text-[11px] truncate max-w-[100px]">{st.assigneeId.name}</span>
                          </div>
                        )}
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-lg font-bold uppercase tracking-wider ${
                            st.isCompleted
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {st.isCompleted ? 'Completed' : 'Pending'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Multi-Cycle Review History */}
          {activeTab === 'history' && (
            <div className="space-y-3 animate-in fade-in duration-150">
              {(!task.reviewHistory || task.reviewHistory.length === 0) ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  <History className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    This is the first review cycle for this task. No prior review history recorded.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {task.reviewHistory.map((rev, idx) => {
                    const meta = DECISION_META[rev.decision] || DECISION_META.resubmitted;
                    const IconComp = meta.icon;
                    return (
                      <div
                        key={rev._id || idx}
                        className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg font-bold border ${meta.badge}`}>
                              <IconComp className="w-3 h-3" />
                              {meta.label}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              by <strong className="text-slate-700 dark:text-slate-200">{rev.reviewerId?.name || 'Reviewer'}</strong>
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {formatDate(rev.createdAt, 'dateTime')}
                          </span>
                        </div>
                        {rev.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 pl-2 border-l-2 border-slate-200 dark:border-slate-700 mt-1 whitespace-pre-wrap">
                            {rev.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Review Decision Action Form */}
          <form onSubmit={handleSubmit} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                1. Select Review Decision
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Approve Button */}
                <button
                  type="button"
                  onClick={() => setDecision('approve')}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between ${
                    decision === 'approve'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950 dark:text-emerald-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      Approve & Complete
                    </span>
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                        decision === 'approve' ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300'
                      }`}
                    >
                      {decision === 'approve' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Accept deliverables, mark task 100% finished.
                  </p>
                </button>

                {/* Request Changes Button */}
                <button
                  type="button"
                  onClick={() => setDecision('changes_requested')}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between ${
                    decision === 'changes_requested'
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500/20 text-amber-950 dark:text-amber-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <RotateCcw className="w-4 h-4" />
                      Request Changes
                    </span>
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                        decision === 'changes_requested' ? 'border-amber-500 bg-amber-500' : 'border-slate-300'
                      }`}
                    >
                      {decision === 'changes_requested' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Send back to squad for rework with feedback.
                  </p>
                </button>

                {/* Reject Task Button */}
                <button
                  type="button"
                  onClick={() => setDecision('reject')}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between ${
                    decision === 'reject'
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 ring-2 ring-rose-500/20 text-rose-950 dark:text-rose-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                      <Ban className="w-4 h-4" />
                      Reject Task
                    </span>
                    <span
                      className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${
                        decision === 'reject' ? 'border-rose-500 bg-rose-500' : 'border-slate-300'
                      }`}
                    >
                      {decision === 'reject' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Block or terminate task due to invalid work.
                  </p>
                </button>
              </div>
            </div>

            {/* Role / Policy Warning Callouts */}
            {!canApprove && (
              <div className="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/30 flex items-start gap-2.5 text-xs text-blue-800 dark:text-blue-300">
                <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Reviewer Scope Notice:</span>
                  <span>
                    {isAssignee
                      ? 'You are an assigned squad member on this task. Policy prohibits self-approval of own work. You may review evidence and leave notes, but formal sign-off must be completed by your Lead or Manager.'
                      : 'You have Squad Reviewer inspection permissions. You can request changes or provide feedback notes. Formal "Approve & Complete" sign-off requires Project Manager approval.'}
                  </span>
                </div>
              </div>
            )}

            {/* Notes & Feedback Textarea */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  2. Review Feedback & Instructions{' '}
                  {(decision === 'changes_requested' || decision === 'reject') && (
                    <span className="text-rose-500">* (Mandatory)</span>
                  )}
                </label>
                <span className="text-[11px] text-slate-400 font-mono">
                  {notes.length}/2000
                </span>
              </div>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  decision === 'approve'
                    ? 'Optional sign-off remarks, congratulations, or quality notes...'
                    : decision === 'changes_requested'
                    ? 'Specify clearly what corrections, fixes, or additional deliverables are needed before re-evaluating...'
                    : 'Provide the official rejection reason for audit records...'
                }
                className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none"
              />
            </div>

            {/* Modal Footer Actions */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || (decision === 'approve' && !canApprove)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed ${
                  decision === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                    : decision === 'changes_requested'
                    ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-500/20'
                    : 'bg-rose-600 hover:bg-rose-700 shadow-rose-500/20'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Decision...</span>
                  </>
                ) : (
                  <>
                    {decision === 'approve' && <CheckCircle2 className="w-4 h-4" />}
                    {decision === 'changes_requested' && <RotateCcw className="w-4 h-4" />}
                    {decision === 'reject' && <Ban className="w-4 h-4" />}
                    <span>
                      {decision === 'approve'
                        ? 'Confirm Approval & Complete'
                        : decision === 'changes_requested'
                        ? 'Send Back for Changes'
                        : 'Reject Task'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
