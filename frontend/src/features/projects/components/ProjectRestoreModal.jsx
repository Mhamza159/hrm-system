/**
 * @file ProjectRestoreModal.jsx
 * @description Safe confirmation modal to restore an archived project charter back to active status.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 */

import React, { useState } from 'react';
import { X, RotateCcw, CheckCircle2, Loader2 } from 'lucide-react';
import { useRestoreProjectMutation } from '../projectsApi.js';
import { toast } from 'sonner';

export const ProjectRestoreModal = ({ isOpen, onClose, project }) => {
  const [restoreProject, { isLoading }] = useRestoreProjectMutation();
  const [reason, setReason] = useState('');

  if (!isOpen || !project) return null;

  const handleRestore = async () => {
    try {
      await restoreProject({ id: project._id, reason: reason.trim() }).unwrap();
      toast.success(`Project "${project.name}" restored to active status`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to restore project');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-emerald-500/5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Restore Project</h2>
              <p className="text-xs text-muted-foreground">{project.name} ({project.code})</p>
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
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold">Reactivation Notice</span>
              <p className="leading-relaxed">
                Restoring this project will return its status to <strong>Active</strong>. Assigned members and teams will immediately regain access to log timesheets and manage tasks.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Reason for Restoration (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Scope renewed for Phase 2, reactivation approved by client..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Footer Actions */}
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
              type="button"
              onClick={handleRestore}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Restore
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
