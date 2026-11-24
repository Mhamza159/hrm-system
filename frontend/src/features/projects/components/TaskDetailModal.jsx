/**
 * @file TaskDetailModal.jsx
 * @description Comprehensive inspection dialog for tasks with real-time interactive subtask check-offs and approval controls.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 */

import React, { useState } from 'react';
import {
  X,
  CheckSquare,
  Clock,
  Calendar,
  Users,
  Shield,
  CheckCircle2,
  AlertTriangle,
  FolderKanban,
  Edit,
  Send,
  Loader2,
  CheckCheck
} from 'lucide-react';
import {
  useGetTaskByIdQuery,
  useToggleSubtaskMutation,
  useSubmitTaskForReviewMutation
} from '../tasksApi.js';
import { TaskApprovalModal } from './TaskApprovalModal.jsx';
import AttachmentList from './AttachmentList.jsx';
import CommentThread from './CommentThread.jsx';
import ActivityTimeline from './ActivityTimeline.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { toast } from 'sonner';

export const TaskDetailModal = ({ isOpen, onClose, taskId, onEdit }) => {
  const { data: taskRes, isLoading: isTaskLoading } = useGetTaskByIdQuery(taskId, {
    skip: !isOpen || !taskId
  });

  const [toggleSubtask, { isLoading: isToggling }] = useToggleSubtaskMutation();
  const [submitForReview, { isLoading: isSubmitting }] = useSubmitTaskForReviewMutation();

  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);

  if (!isOpen || !taskId) return null;

  const task = taskRes?.data;

  const handleToggleSubtask = async (subtaskId, currentStatus) => {
    try {
      await toggleSubtask({
        id: task._id,
        subtaskId,
        isCompleted: !currentStatus
      }).unwrap();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update subtask');
    }
  };

  const handleSubmitForReview = async () => {
    try {
      await submitForReview({ id: task._id }).unwrap();
      toast.success('Task submitted for review');
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to submit task for review');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {task?.taskCode || 'TASK'}
                </span>
                <span className="text-muted-foreground text-xs">·</span>
                <span className="text-xs text-muted-foreground capitalize">
                  {task?.status?.replace('_', ' ') || 'loading...'}
                </span>
              </div>
              <h2 className="text-base font-semibold text-foreground truncate max-w-md">
                {task?.title || 'Loading task details...'}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        {isTaskLoading || !task ? (
          <div className="p-12 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
            Loading task specifications...
          </div>
        ) : (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {/* Review Status Banner */}
            {task.status === 'in_review' && (
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300">
                <div className="flex items-center gap-2.5 text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <div>
                    <span className="font-semibold block">Under Manager Review</span>
                    <span>Task has been submitted for completion approval.</span>
                  </div>
                </div>
                <Can I="task.manage">
                  <button
                    onClick={() => setIsApprovalModalOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition"
                  >
                    Decide Review
                  </button>
                </Can>
              </div>
            )}

            {/* Approved Banner */}
            {task.status === 'completed' && task.approvedAt && (
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                <div>
                  <span className="font-semibold">Sign-off Approved</span>
                  <span className="text-muted-foreground ml-1.5">
                    by {task.approvedBy?.name || 'Manager'} on {new Date(task.approvedAt).toLocaleDateString()}
                  </span>
                  {task.approvalNotes && <p className="italic text-[11px] mt-0.5">"{task.approvalNotes}"</p>}
                </div>
              </div>
            )}

            {/* Project Context */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <FolderKanban className="h-4 w-4 text-emerald-500" />
                <span>Project:</span>
                <span className="font-semibold text-foreground">{task.projectId?.name}</span>
                <span className="font-mono text-[11px]">({task.projectId?.code})</span>
              </div>
              {task.projectId?.departmentId && (
                <span className="text-muted-foreground">· Dept: {task.projectId.departmentId.name}</span>
              )}
            </div>

            {/* Description */}
            {task.description && (
              <div>
                <h4 className="text-xs font-medium text-muted-foreground mb-1">Description</h4>
                <p className="text-sm text-foreground bg-muted/20 p-3 rounded-lg border border-border/50 whitespace-pre-wrap">
                  {task.description}
                </p>
              </div>
            )}

            {/* Metrics Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-border bg-card">
                <span className="text-muted-foreground block text-[11px]">Priority</span>
                <span className="font-semibold text-foreground capitalize mt-0.5 block">{task.priority}</span>
              </div>
              <div className="p-3 rounded-xl border border-border bg-card">
                <span className="text-muted-foreground block text-[11px]">Due Date</span>
                <span className="font-semibold text-foreground mt-0.5 block">
                  {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No deadline'}
                </span>
              </div>
              <div className="p-3 rounded-xl border border-border bg-card">
                <span className="text-muted-foreground block text-[11px]">Estimated</span>
                <span className="font-semibold text-foreground mt-0.5 block">{task.estimatedHours || 0} hrs</span>
              </div>
              <div className="p-3 rounded-xl border border-border bg-card">
                <span className="text-muted-foreground block text-[11px]">Progress</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 block">{task.progress || 0}%</span>
              </div>
            </div>

            {/* Assignees */}
            <div>
              <h4 className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                Assigned Team Members ({task.assigneeIds?.length || 0})
              </h4>
              <div className="flex flex-wrap gap-2">
                {task.assigneeIds && task.assigneeIds.length > 0 ? (
                  task.assigneeIds.map((assignee) => (
                    <div
                      key={assignee._id}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-muted/30 text-xs text-foreground"
                    >
                      <div className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="font-medium">{assignee.name}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">({assignee.employeeCode})</span>
                    </div>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground italic">No members assigned</span>
                )}
              </div>
            </div>

            {/* Interactive Subtask Checklist */}
            <div className="space-y-2 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <CheckCheck className="h-4 w-4 text-emerald-500" />
                  Subtask Checklist ({task.subtasks?.length || 0})
                </h4>
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                  {task.subtasks?.filter((s) => s.isCompleted).length || 0} / {task.subtasks?.length || 0} completed
                </span>
              </div>

              {/* Progress bar */}
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                  style={{ width: `${task.progress || 0}%` }}
                />
              </div>

              <div className="space-y-1.5 pt-1">
                {task.subtasks && task.subtasks.length > 0 ? (
                  task.subtasks.map((sub) => (
                    <div
                      key={sub._id}
                      onClick={() => handleToggleSubtask(sub._id, sub.isCompleted)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                        sub.isCompleted
                          ? 'bg-emerald-500/5 border-emerald-500/20 text-muted-foreground line-through'
                          : 'bg-background border-border text-foreground hover:bg-muted/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={sub.isCompleted}
                          onChange={() => {}} // handled by parent div click
                          className="h-4 w-4 rounded border-input text-emerald-600 focus:ring-emerald-500/20 pointer-events-none"
                        />
                        <span className="font-medium">{sub.title}</span>
                      </div>
                      {sub.completedAt && (
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {new Date(sub.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="p-4 text-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                    No subtasks defined. Use edit to add checklist items.
                  </div>
                )}
              </div>
            </div>

            {/* Task Attachments Section */}
            <div className="pt-2 border-t border-border">
              <AttachmentList
                entityType="Task"
                entityId={task._id}
                title="Task Attachments & Evidence"
              />
            </div>

            {/* Task Discussions & Collaboration Section */}
            <div className="pt-2 border-t border-border">
              <CommentThread
                entityType="Task"
                entityId={task._id}
                title="Discussions & Collaboration"
              />
            </div>

            {/* Task Activity & Audit Trail */}
            <div className="pt-2 border-t border-border">
              <ActivityTimeline
                targetType="task"
                targetId={task._id}
                title="Task Activity & Audit Trail"
              />
            </div>

            {/* Footer Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-border">
              <div>
                <Can I="task.manage">
                  <button
                    onClick={() => {
                      onClose();
                      onEdit(task);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-input bg-background hover:bg-muted transition"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    Edit Task
                  </button>
                </Can>
              </div>

              <div className="flex items-center gap-2">
                {task.status !== 'completed' && task.status !== 'in_review' && (
                  <button
                    onClick={handleSubmitForReview}
                    disabled={isSubmitting}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
                  >
                    {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Submit for Review
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="px-4 py-1.5 text-xs font-medium rounded-lg border border-input bg-background hover:bg-muted transition"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Approval Modal */}
      {task && (
        <TaskApprovalModal
          isOpen={isApprovalModalOpen}
          onClose={() => setIsApprovalModalOpen(false)}
          task={task}
        />
      )}
    </div>
  );
};
