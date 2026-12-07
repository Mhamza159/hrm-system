/**
 * @file EncashmentRequestModal.jsx
 * @description Interactive Leave Encashment claim submission modal with real-time payout simulator (M6 Leave & Calendar).
 */

import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import {
  Coins,
  X,
  Sparkles,
  AlertCircle,
  HelpCircle,
  Calculator,
  Loader2,
  Calendar
} from 'lucide-react';
import {
  useRequestLeaveEncashmentMutation,
  useGetEncashmentPreviewQuery,
  useGetLeaveBalanceQuery,
  useGetLeaveTypesQuery
} from '../leavesApi.js';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

export function EncashmentRequestModal({ isOpen, onClose, selectedYear = new Date().getFullYear(), onSuccess }) {
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [requestedDays, setRequestedDays] = useState(5);
  const [remarks, setRemarks] = useState('');

  const { data: balanceData, isLoading: isLoadingBalance } = useGetLeaveBalanceQuery(
    { year: selectedYear },
    { skip: !isOpen }
  );
  const balances = balanceData?.data?.balances || [];

  const { data: typesData, isLoading: isLoadingTypes } = useGetLeaveTypesQuery(
    { isActive: true },
    { skip: !isOpen }
  );
  const leaveTypes = typesData?.data || [];
  const paidTypes = leaveTypes.filter((t) => t.isPaid);

  const { data: previewData, isLoading: isLoadingPreview } = useGetEncashmentPreviewQuery(
    { year: selectedYear },
    { skip: !isOpen }
  );
  const preview = previewData?.data;

  const [requestEncashment, { isLoading: isSubmitting }] = useRequestLeaveEncashmentMutation();

  // Set default category when available
  useEffect(() => {
    if (paidTypes.length > 0 && !selectedTypeId) {
      setSelectedTypeId(paidTypes[0]._id);
    }
  }, [paidTypes, selectedTypeId]);

  if (!isOpen) return null;

  // GET /leaves/balance returns each category as { leaveType: {populated}, availableDays, ... }
  const currentCatBalance = balances.find(
    (b) => String(b.leaveType?._id || b.leaveTypeId?._id || b.leaveTypeId || '') === String(selectedTypeId || '')
  );

  const availableDays = currentCatBalance
    ? currentCatBalance.availableDays ??
      Math.max(
        0,
        (currentCatBalance.allocatedDays || 0) +
          (currentCatBalance.carriedForwardDays || 0) -
          (currentCatBalance.usedDays || 0) -
          (currentCatBalance.pendingDays || 0) -
          (currentCatBalance.encashedDays || 0)
      )
    : 0;

  const dailyRatePkr = preview?.dailyRatePaisa ? preview.dailyRatePaisa / 100 : 0;
  const maxRequestable = Math.min(availableDays, preview?.remainingCap ?? 0);
  const estimatedPayoutPkr = dailyRatePkr ? Math.round(requestedDays * dailyRatePkr) : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedTypeId) {
      toast.error('Please select an eligible paid leave category.');
      return;
    }
    if (requestedDays <= 0) {
      toast.error('Requested days must be greater than zero.');
      return;
    }
    if (requestedDays > maxRequestable) {
      toast.error(`You can encash at most ${maxRequestable} day(s) currently.`);
      return;
    }

    try {
      const res = await requestEncashment({
        leaveTypeId: selectedTypeId,
        year: selectedYear,
        days: Number(requestedDays),
        remarks: remarks.trim()
      }).unwrap();

      toast.success(
        `Leave encashment request ${res?.data?.referenceNo || ''} submitted successfully! Quota held.`
      );
      if (onSuccess) onSuccess();
      onClose();
      setRemarks('');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to submit encashment claim.');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg rounded-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        {/* Header (Pinned) */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center text-[#00C471]">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Request Leave Encashment</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                FY {selectedYear} • Real-time payout preview via Payroll
              </p>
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

        {/* Body (Scrollable) */}
        <form id="encashment-form" onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Category Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Eligible Paid Category <span className="text-rose-500">*</span>
            </label>
            <Select
              value={selectedTypeId}
              onChange={(e) => setSelectedTypeId(e.target.value)}
              disabled={isLoadingTypes || paidTypes.length === 0}
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs rounded-xl px-3.5 py-2.5 focus:border-[#00C471] focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden"
            >
              {paidTypes.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </Select>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Unutilized Available Quota:</span>
              <span className="font-bold text-slate-900 dark:text-white">{availableDays} day(s)</span>
            </div>
          </div>

          {/* Requested Days Slider & Number Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Days to Encash <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                Remaining Cap: {preview?.remainingCap ?? 0} days
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0.5"
                max={Math.max(0.5, maxRequestable)}
                step="0.5"
                value={requestedDays}
                onChange={(e) => setRequestedDays(Number(e.target.value))}
                required
                disabled={maxRequestable <= 0}
                className="w-28 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-sm font-bold rounded-xl px-3 py-2 text-center focus:border-[#00C471] focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden"
              />
              <input
                type="range"
                min="0.5"
                max={Math.max(0.5, maxRequestable)}
                step="0.5"
                value={requestedDays}
                onChange={(e) => setRequestedDays(Number(e.target.value))}
                disabled={maxRequestable <= 0}
                className="flex-1 accent-[#00C471] cursor-pointer"
              />
            </div>
            {maxRequestable <= 0 && (
              <p className="mt-1 text-[11px] text-rose-500 font-medium">
                You have reached your annual encashment cap or have 0 unutilized days available.
              </p>
            )}
          </div>

          {/* Real-time Calculation Simulator Card */}
          {dailyRatePkr > 0 ? (
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                <Calculator className="w-4 h-4 text-[#00C471]" />
                <span>Financial Payout Simulator</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-emerald-200/60 dark:border-emerald-800/30">
                <div className="text-slate-600 dark:text-slate-400">
                  Daily Rate Basis:
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Basic Salary ÷ 30</div>
                </div>
                <div className="text-right font-semibold text-slate-900 dark:text-slate-100">
                  PKR {dailyRatePkr.toLocaleString()}
                </div>
                <div className="text-slate-600 dark:text-slate-400">Claim Volume:</div>
                <div className="text-right font-semibold text-slate-900 dark:text-slate-100">
                  {requestedDays} {requestedDays === 1 ? 'day' : 'days'}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-emerald-200 dark:border-emerald-800/40">
                <span className="text-xs font-bold text-slate-900 dark:text-white">Estimated Gross Payout:</span>
                <span className="text-base font-extrabold text-[#00C471]">
                  PKR {estimatedPayoutPkr.toLocaleString()}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                * Quota will be held immediately. Approved funds will be disbursed via next monthly payroll.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Active Salary Structure Required</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                  No basic salary is active on your profile. Payout rates cannot be calculated without an approved compensation record.
                </p>
              </div>
            </div>
          )}

          {/* Remarks */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Justification / Remarks
            </label>
            <textarea
              rows="2"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Annual unutilized quota encashment prior to fiscal rollover"
              className="w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs rounded-xl p-3 focus:border-[#00C471] focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden resize-none"
            />
          </div>
        </form>

        {/* Footer (Pinned) */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#13221B] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="encashment-form"
            disabled={isSubmitting || maxRequestable <= 0 || dailyRatePkr <= 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Submitting Claim...</span>
              </>
            ) : (
              <>
                <Coins className="w-3.5 h-3.5" />
                <span>Submit Encashment Claim</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default EncashmentRequestModal;
