/**
 * @file TeamArchiveModal.jsx
 * @description Safety Confirmation Dialog for Archiving a Team.
 */

import React, { useState } from 'react';
import { X, Archive, AlertTriangle } from 'lucide-react';
import { useArchiveTeamMutation } from '../teamsApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const TeamArchiveModal = ({ isOpen, onClose, team }) => {
  const [reason, setReason] = useState('');
  const [archiveTeam, { isLoading }] = useArchiveTeamMutation();
  useModalDismiss(isOpen && Boolean(team), onClose);

  if (!isOpen || !team) return null;

  const handleArchive = async (e) => {
    e.preventDefault();
    try {
      await archiveTeam({ id: team._id, reason: reason.trim() }).unwrap();
      toast.success(`Team "${team.name}" archived successfully`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to archive team');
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
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center">
            <Archive className="w-5 h-5" />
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
            Archive Team "{team.name}"?
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Archived teams will not appear in active project pickers. All member rosters, project histories, and task assignments remain strictly preserved.
          </p>
        </div>

        <form onSubmit={handleArchive} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Reason for Archival (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Squad dissolved following product completion..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
            />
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
              type="submit"
              disabled={isLoading}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 shadow-sm transition-all"
            >
              {isLoading ? 'Archiving...' : 'Confirm Archive'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
