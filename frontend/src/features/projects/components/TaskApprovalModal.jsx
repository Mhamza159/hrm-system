/**
 * @file TaskApprovalModal.jsx
 * @description Decision dialog for project managers and squad leaders to approve or request changes on tasks.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 */

import React, { useState } from 'react';
import { X, ShieldCheck, CheckCircle2, RotateCcw, Loader2 } from 'lucide-react';
import { useApproveTaskMutation } from '../tasksApi.js';
import { toast } from 'sonner';

export const TaskApprovalModal = ({ isOpen, onClose, task }) => {
  const [approveTask, { isLoading }] = useApproveTaskMutation();
  const [decision, setDecision] = useState('approve'); // 'approve' | 'reject'
  const [notes, setNotes] = useState('');

  if (!isOpen || !task) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      await approveTask({
        id: task._id,
        approved: decision === 'approve',
        notes: notes.trim()
      }).unwrap();

      toast.success(
        decision === 'approve'
          ? `Task "${task.title}" approved and completed.`
          : `Task "${task.title}" returned for rework.`
      );
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to submit review decision');
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Task Review Decision</h2>
              <p className="text-xs text-muted-foreground">{task.taskCode} · {task.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-foreground mb-2">Review Decision</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDecision('approve')}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-medium transition ${
                  decision === 'approve'
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold shadow-sm'
                    : 'bg-background border-border text-muted-foreground hover:bg-muted'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve & Complete
              </button>

              <button
                type="button"
                onClick={() => setDecision('reject')}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-medium transition ${
                  decision === 'reject'
                    ? 'bg-amber-500/10 border-amber-500 text-amber-600 dark:text-amber-400 font-semibold shadow-sm'
                    : 'bg-background border-border text-muted-foreground hover:bg-muted'
                }`}
              >
                <RotateCcw className="h-4 w-4" />
                Request Changes
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Review Feedback & Sign-off Notes
            </label>
            <textarea
              rows={3}
              placeholder={decision === 'approve' ? 'e.g. Meets quality guidelines, passes test suite...' : 'e.g. Please add error handling for edge cases...'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-input bg-background text-foreground hover:bg-muted transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg text-white shadow-sm transition disabled:opacity-50 ${
                decision === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Decision
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
