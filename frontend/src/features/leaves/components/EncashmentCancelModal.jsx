/**
 * @file EncashmentCancelModal.jsx
 * @description Confirmation modal for employee self-withdrawal of pending leave encashment claims (US4 / T010).
 */

import React, { useState } from 'react';
import { toast } from 'sonner';
import { Undo2, X, AlertTriangle, Loader2 } from 'lucide-react';
import { useCancelLeaveEncashmentMutation } from '../leavesApi.js';

export function EncashmentCancelModal({ encashment, isOpen, onClose, onSuccess }) {
  const [reason, setReason] = useState('');
  const [cancelEncashment, { isLoading }] = useCancelLeaveEncashmentMutation();

  if (!isOpen || !encashment) return null;

  const handleConfirm = async (e) => {
    e.preventDefault();
    try {
      await cancelEncashment({
        id: encashment._id,
        reason: reason.trim() || undefined
      }).unwrap();

      toast.success(
        `Encashment claim ${encashment.referenceNo || ''} withdrawn. ${encashment.days} day(s) restored to your balance.`
      );
      if (onSuccess) onSuccess();
      onClose();
      setReason('');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to withdraw encashment claim.');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-md rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Undo2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Withdraw Encashment Claim</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Ref: {encashment.referenceNo || 'ENC-PENDING'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#13221B] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleConfirm} className="p-6 space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">
                Are you sure you want to withdraw this claim?
              </p>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                Withdrawing this claim for <strong className="text-slate-900 dark:text-white">{encashment.days} day(s)</strong> (estimated payout PKR {((encashment.totalAmountPaisa || 0) / 100).toLocaleString()}) will immediately release the hold and restore the quota to your leave balance.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Reason for Withdrawal (Optional)
            </label>
            <textarea
              rows="3"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Planning to utilize annual leaves instead of encashing"
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs rounded-xl p-3 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-hidden resize-none"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#13221B] transition-colors cursor-pointer"
            >
              Keep Claim
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Withdrawing...</span>
                </>
              ) : (
                <>
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Confirm Withdrawal</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default EncashmentCancelModal;
