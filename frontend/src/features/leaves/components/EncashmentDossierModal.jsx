/**
 * @file EncashmentDossierModal.jsx
 * @description Comprehensive Audit & Inspection Dossier for Leave Encashment claims (US5 / T012).
 */

import React from 'react';
import {
  FileText,
  X,
  Coins,
  Calendar,
  CheckCircle2,
  Clock,
  XCircle,
  Undo2,
  AlertCircle,
  CreditCard,
  Briefcase,
  User,
  ShieldCheck,
  Calculator
} from 'lucide-react';
import { useGetLeaveEncashmentByIdQuery } from '../leavesApi.js';
import { cn } from '../../../lib/utils.js';

const STATUS_CONFIG = {
  pending: {
    bg: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/50',
    icon: Clock,
    label: 'Pending Review'
  },
  approved: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50',
    icon: CheckCircle2,
    label: 'Approved'
  },
  processed: {
    bg: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800/50',
    icon: CheckCircle2,
    label: 'Payroll Processed'
  },
  rejected: {
    bg: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/50',
    icon: XCircle,
    label: 'Rejected'
  },
  cancelled: {
    bg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    icon: Undo2,
    label: 'Withdrawn'
  }
};

const PAYMENT_STATUS_CONFIG = {
  unpaid: {
    bg: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    label: 'Unpaid'
  },
  in_payroll: {
    bg: 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800/50',
    label: 'In Payroll Run'
  },
  paid: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50',
    label: 'Disbursed / Paid'
  }
};

export function EncashmentDossierModal({ encashmentId, isOpen, onClose }) {
  const { data, isLoading } = useGetLeaveEncashmentByIdQuery(encashmentId, {
    skip: !isOpen || !encashmentId
  });

  if (!isOpen) return null;

  const enc = data?.data;
  const statusCfg = STATUS_CONFIG[enc?.status] || STATUS_CONFIG.pending;
  const StatusIcon = statusCfg.icon;
  const paymentCfg = PAYMENT_STATUS_CONFIG[enc?.paymentStatus] || PAYMENT_STATUS_CONFIG.unpaid;

  const emp = enc?.employeeId || {};
  const leaveType = enc?.leaveTypeId || {};
  const balances = enc?.leaveBalances || [];
  const currentCatBalance = balances.find(
    (b) => (b.leaveTypeId?._id || b.leaveTypeId)?.toString() === leaveType?._id?.toString()
  );

  const snapshot = enc?.calculationSnapshot || {};
  const basicSalaryPaisa = snapshot.basicSalaryPaisa || (enc?.dailyRatePaisa ? enc.dailyRatePaisa * 30 : 0);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-2xl rounded-2xl flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        {/* Pinned Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center text-[#00C471]">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Encashment Audit Dossier</h3>
                <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold border border-slate-200 dark:border-slate-700">
                  {enc?.referenceNo || 'ENC-REF'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Created on {enc?.createdAt ? new Date(enc.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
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

        {/* Scrollable Body */}
        {isLoading ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-8 h-8 mx-auto border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Loading audit dossier & financial records...</p>
          </div>
        ) : enc ? (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {/* Status Strip */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Workflow Status:</span>
                <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border', statusCfg.bg)}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  {statusCfg.label}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Payroll Settlement:</span>
                <span className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border', paymentCfg.bg)}>
                  <CreditCard className="w-3.5 h-3.5" />
                  {paymentCfg.label}
                </span>
              </div>
            </div>

            {/* Applicant Profile */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Applicant Information</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Employee Name</span>
                  <span className="font-bold text-slate-900 dark:text-white">{emp.name || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Employee Code</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{emp.employeeCode || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Department</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{emp.departmentId?.name || '—'}</span>
                </div>
              </div>
            </div>

            {/* Financial Derivation Snapshot */}
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                  <Calculator className="w-4 h-4 text-[#00C471]" />
                  <span>Financial Rate Derivation Snapshot</span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Fixed 30-Day Basis
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-emerald-200/60 dark:border-emerald-800/40">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Basic Salary</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    PKR {(basicSalaryPaisa / 100).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Daily Rate Basis</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">÷ 30 calendar days</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Daily Rate</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    PKR {((enc?.dailyRatePaisa || 0) / 100).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Claim Volume</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {enc?.days} {enc?.days === 1 ? 'day' : 'days'}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-emerald-200 dark:border-emerald-800/40">
                <span className="text-xs font-bold text-slate-900 dark:text-white">Total Gross Payout:</span>
                <span className="text-lg font-black text-[#00C471]">
                  PKR {((enc?.totalAmountPaisa || 0) / 100).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Quota Breakdown Matrix */}
            {currentCatBalance && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Leave Quota Balance Breakdown ({leaveType.name || 'Leave'})</span>
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Allocated</span>
                    <span className="font-bold text-slate-900 dark:text-white">{currentCatBalance.allocatedDays || 0}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Carried</span>
                    <span className="font-bold text-slate-900 dark:text-white">{currentCatBalance.carriedForwardDays || 0}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Used</span>
                    <span className="font-bold text-slate-900 dark:text-white">{currentCatBalance.usedDays || 0}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Pending</span>
                    <span className="font-bold text-slate-900 dark:text-white">{currentCatBalance.pendingDays || 0}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-semibold">Encashed</span>
                    <span className="font-bold text-[#00C471]">{currentCatBalance.encashedDays || 0}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Remaining</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {Math.max(
                        0,
                        (currentCatBalance.allocatedDays || 0) +
                          (currentCatBalance.carriedForwardDays || 0) -
                          (currentCatBalance.usedDays || 0) -
                          (currentCatBalance.pendingDays || 0) -
                          (currentCatBalance.encashedDays || 0)
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Workflow Audit Trail */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Audit & Decision Trail</span>
              </div>
              <div className="space-y-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                {enc?.remarks && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">Applicant Remarks:</span>
                    <p className="text-slate-800 dark:text-slate-200 mt-0.5">{enc.remarks}</p>
                  </div>
                )}

                {enc?.approvedBy && (
                  <div className="p-2.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40">
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 block">Approved By:</span>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {enc.approvedBy.name} ({enc.approvedBy.email}) on {enc.approvedAt ? new Date(enc.approvedAt).toLocaleString() : '—'}
                    </p>
                  </div>
                )}

                {enc?.status === 'rejected' && (
                  <div className="p-2.5 rounded-lg bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40">
                    <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 block">Rejection Justification:</span>
                    <p className="text-rose-900 dark:text-rose-200 font-medium mt-0.5">{enc.rejectionReason || 'No justification provided'}</p>
                  </div>
                )}

                {enc?.status === 'cancelled' && (
                  <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">Withdrawal Details:</span>
                    <p className="text-slate-800 dark:text-slate-200 mt-0.5">
                      Cancelled on {enc.cancelledAt ? new Date(enc.cancelledAt).toLocaleString() : '—'}
                      {enc.cancellationReason ? ` • Reason: ${enc.cancellationReason}` : ''}
                    </p>
                  </div>
                )}

                {enc?.payrollRunId && (
                  <div className="p-2.5 rounded-lg bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800/40 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 block">Linked Payroll Run:</span>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {enc.payrollRunId.name || `Payroll Run #${String(enc.payrollRunId._id || enc.payrollRunId).slice(-6)}`}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400">
                      Disbursement Linked
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-xs text-slate-500">
            Encashment record could not be loaded.
          </div>
        )}

        {/* Pinned Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Close Dossier
          </button>
        </div>
      </div>
    </div>
  );
}

export default EncashmentDossierModal;
