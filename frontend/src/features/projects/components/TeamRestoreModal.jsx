/**
 * @file TeamRestoreModal.jsx
 * @description Safety Confirmation Dialog for Restoring an Archived Team.
 */

import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import { useRestoreTeamMutation } from '../teamsApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const TeamRestoreModal = ({ isOpen, onClose, team }) => {
  const [restoreTeam, { isLoading }] = useRestoreTeamMutation();
  useModalDismiss(isOpen && Boolean(team), onClose);

  if (!isOpen || !team) return null;

  const handleRestore = async () => {
    try {
      await restoreTeam({ id: team._id }).unwrap();
      toast.success(`Team "${team.name}" restored to active status`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to restore team');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-200"
      >
        <div className="flex items-center justify-between">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
            <RotateCcw className="w-5 h-5" />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Restore Team "{team.name}"?
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            This will reactivate the team and make it selectable again across project charters and task allocations.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleRestore}
            disabled={isLoading}
            className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm transition-all"
          >
            {isLoading ? 'Restoring...' : 'Confirm Restore'}
          </button>
        </div>
      </div>
    </div>
  );
};
