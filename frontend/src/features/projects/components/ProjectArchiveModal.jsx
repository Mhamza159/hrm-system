/**
 * @file ProjectArchiveModal.jsx
 * @description Safe confirmation modal to soft-archive an active project charter.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Invariant: Zero permanent deletion. Preserves all history, timesheets, and tasks.
 */

import React, { useState } from 'react';
import { X, Archive, AlertTriangle, Loader2 } from 'lucide-react';
import { useArchiveProjectMutation } from '../projectsApi.js';
import { toast } from 'sonner';

export const ProjectArchiveModal = ({ isOpen, onClose, project }) => {
  const [archiveProject, { isLoading }] = useArchiveProjectMutation();
  const [reason, setReason] = useState('');

  if (!isOpen || !project) return null;

  const handleArchive = async () => {
    try {
      await archiveProject({ id: project._id, reason: reason.trim() }).unwrap();
      toast.success(`Project "${project.name}" archived successfully`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to archive project');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-amber-500/5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <Archive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">Archive Project</h2>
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
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold">Soft-Archive Confirmation</span>
              <p className="leading-relaxed">
                Archived projects will be hidden from daily timesheet logging and active project dashboards. All historical logs, budget data, tasks, and audit records remain preserved and can be restored at any time.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Reason for Archiving (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Project successfully delivered, client put scope on hold..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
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
              onClick={handleArchive}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 shadow-sm transition disabled:opacity-50"
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Archive Project
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
