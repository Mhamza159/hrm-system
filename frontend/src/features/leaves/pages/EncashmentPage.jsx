/**
 * @file EncashmentPage.jsx
 * @description Enterprise Leave Encashment Registry, Quota Reconciliation & Payroll Payout Queue.
 *
 * SPECIFICATION:
 * - Module: M6 Leave & Calendar
 * - Features:
 *   1. Full-fidelity status filtering (All, Pending, Approved, Processed, Rejected, Withdrawn).
 *   2. Server-side pagination with "View per page" (10, 25, 50, 100) and numbered page pills.
 *   3. Real-time applicant search by Name, Employee Code, and Reference Number.
 *   4. Live rate calculations (Basic Salary ÷ 30) and annual quota cap validation.
 *   5. Full lifecycle audit: Request claim, HR decision, employee withdrawal, and dossier inspection.
 * - Aesthetics: Elvara Emerald (#00C471), Enterprise Slate surfaces, dark craft styling.
 */

import React, { useState, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Coins,
  Plus,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Search,
  RefreshCw,
  Eye,
  Check,
  X,
  Undo2,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Filter,
  Sparkles
} from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import {
  useGetLeaveEncashmentsQuery,
  useGetEncashmentPreviewQuery,
  useDecideLeaveEncashmentMutation,
  useGetLeaveBalanceQuery
} from '../leavesApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { cn } from '../../../lib/utils.js';
import { EncashmentRequestModal } from '../components/EncashmentRequestModal.jsx';
import { EncashmentDossierModal } from '../components/EncashmentDossierModal.jsx';
import { EncashmentCancelModal } from '../components/EncashmentCancelModal.jsx';
import { Select } from '../../../components/common/Select.jsx';

const STATUS_TABS = [
  { id: 'all', label: 'All Claims', icon: Coins },
  { id: 'pending', label: 'Pending Review', icon: Clock },
  { id: 'approved', label: 'Approved', icon: CheckCircle2 },
  { id: 'processed', label: 'Payroll Processed', icon: CheckCircle2 },
  { id: 'rejected', label: 'Rejected', icon: XCircle },
  { id: 'cancelled', label: 'Withdrawn', icon: Undo2 }
];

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
    label: 'In Payroll'
  },
  paid: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50',
    label: 'Disbursed'
  }
};

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 3) {
    return [1, 2, 3, 4, '...', totalPages];
  }
  if (currentPage >= totalPages - 2) {
    return [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
}

export function EncashmentPage() {
  const { user, isSuperAdmin } = useAuth();
  const { can } = usePermission();

  const canDecide = isSuperAdmin || can('leave.encash', 'all');
  const canRequest = !isSuperAdmin && can('leave.encash');
  const myEmployeeId = String(user?.employeeId?._id || user?.employeeId || '');

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [activeTab, setActiveTab] = useState('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // Modals
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [inspectingId, setInspectingId] = useState(null);
  const [cancellingClaim, setCancellingClaim] = useState(null);
  const [rejectingClaim, setRejectingClaim] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // 1. Pending badge count query
  const { data: pendingBadgeData, refetch: refetchPendingBadge } = useGetLeaveEncashmentsQuery({
    year: selectedYear,
    status: 'pending',
    limit: 1
  });
  const pendingCount = pendingBadgeData?.meta?.total ?? (Array.isArray(pendingBadgeData?.data) ? pendingBadgeData.data.filter(x => x.status === 'pending').length : 0);

  // 2. Active encashments query with server-side filtering & pagination
  const queryParams = useMemo(() => {
    const params = {
      year: selectedYear,
      page,
      limit
    };
    if (activeTab !== 'all') {
      params.status = activeTab;
    }
    if (searchTerm.trim()) {
      params.search = searchTerm.trim();
    }
    return params;
  }, [selectedYear, activeTab, searchTerm, page, limit]);

  // currentData (not data): when the tab/search/page changes, the previous tab's rows must not
  // stay on screen under the new heading while the new list loads.
  const {
    currentData: encashmentsResponse,
    isFetching,
    refetch
  } = useGetLeaveEncashmentsQuery(queryParams);
  const isLoading = isFetching && !encashmentsResponse;

  // Safely extract list and pagination meta
  const encashmentsList = useMemo(() => {
    if (Array.isArray(encashmentsResponse?.data)) {
      return encashmentsResponse.data;
    }
    return [];
  }, [encashmentsResponse]);

  const meta = encashmentsResponse?.meta || {
    page: 1,
    limit: 10,
    total: encashmentsList.length,
    totalPages: Math.max(1, Math.ceil(encashmentsList.length / limit))
  };
  const totalPages = Math.max(1, meta.totalPages || 1);

  // Summary Metrics
  const { data: balanceData, refetch: refetchBalance } = useGetLeaveBalanceQuery({ year: selectedYear });
  const { data: previewData, refetch: refetchPreview } = useGetEncashmentPreviewQuery(
    { year: selectedYear },
    { skip: !canRequest }
  );
  const preview = previewData?.data;

  const [decideEncashment, { isLoading: isDeciding }] = useDecideLeaveEncashmentMutation();

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setPage(1);
  };

  const handleSearchChange = (val) => {
    setSearchTerm(val);
    setPage(1);
  };

  const handleDecide = async (id, action, justification = '') => {
    if (action === 'reject' && (!justification || justification.trim().length < 5)) {
      toast.error('Rejection requires a reason of at least 5 characters.');
      return;
    }

    try {
      await decideEncashment({
        id,
        action,
        rejectionReason: justification.trim() || undefined
      }).unwrap();

      toast.success(`Encashment claim ${action}d successfully.`);
      setRejectingClaim(null);
      setRejectReason('');
      refetch();
      refetchPendingBadge?.();
      refetchBalance?.();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || `Failed to ${action} claim.`);
    }
  };

  const startRecord = meta.total === 0 ? 0 : (page - 1) * limit + 1;
  const endRecord = Math.min(page * limit, meta.total);

  // KPI Calculations across current query or summary
  const totalApprovedPaisa = useMemo(() => {
    return encashmentsList
      .filter((e) => e.status === 'approved' || e.status === 'processed')
      .reduce((acc, curr) => acc + (curr.totalAmountPaisa || 0), 0);
  }, [encashmentsList]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Leave Encashment"
        subtitle="Turn unused paid leave into payroll payouts."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                refetch();
                refetchPendingBadge?.();
                refetchBalance?.();
                refetchPreview?.();
              }}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              title="Refresh encashment claims"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin text-[#00C471]')} />
              <span>{isFetching ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            {canRequest && (
              <button
                type="button"
                onClick={() => setIsRequestModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 h-9 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Request Encashment</span>
              </button>
            )}
          </div>
        }
      />

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-3.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center text-[#00C471]">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">
              PKR {(totalApprovedPaisa / 100).toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Approved Payout in View ({selectedYear})</div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-3.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">{pendingCount}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Claims Awaiting Review</div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-3.5 shadow-xs">
          <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/50 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">
              {canRequest && preview ? `${preview.remainingCap} of ${preview.maxDays} days` : '30-Day Basis'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {canRequest ? `Annual Encashment Limit (${selectedYear})` : 'Fixed Formula: Basic Salary ÷ 30'}
            </div>
          </div>
        </div>
      </section>

      {/* Main Registry Section */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        {/* Navigation & Controls Bar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
            {STATUS_TABS.map((tab) => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap border',
                    isActive
                      ? 'bg-[#00C471] text-white border-emerald-500 shadow-xs shadow-emerald-500/25'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  <TabIcon
                    className={cn(
                      'w-3.5 h-3.5 transition-colors',
                      isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'
                    )}
                  />
                  <span>{tab.label}</span>
                  {tab.id === 'pending' && pendingCount > 0 && (
                    <span
                      className={cn(
                        'px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none transition-colors',
                        isActive ? 'bg-white/25 text-white' : 'bg-amber-500 text-white'
                      )}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Controls: Search & Year */}
          <div className="flex items-center gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search reference, employee, code..."
                className="w-full bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs rounded-xl pl-9 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all h-9"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Year Selector */}
            <Select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setPage(1);
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer shadow-2xs"
            >
              {[currentYear + 1, currentYear, currentYear - 1, currentYear - 2].map((yr) => (
                <option key={yr} value={yr}>
                  FY {yr}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Table Content */}
        {isLoading ? (
          <div className="py-8">
            <ScreenSkeleton
              variant="table"
              title="Leave Encashment Registry"
              message="Calculating unutilized leave quotas, daily rates, and claims..."
              rows={4}
            />
          </div>
        ) : encashmentsList.length === 0 ? (
          <div className="py-14 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
              <Coins className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {searchTerm
                ? `No encashment claims match "${searchTerm}"`
                : activeTab === 'pending'
                  ? 'All caught up!'
                  : `No ${activeTab} encashment records for ${selectedYear}.`}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
              {searchTerm
                ? 'Try searching with a different employee name, reference number, or employee code.'
                : activeTab === 'pending'
                  ? 'There are currently no encashment claims awaiting manager review.'
                  : 'Eligible employees with unutilized paid leave entitlement can submit claims above.'}
            </p>
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                className="mt-3 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[940px] text-left border-collapse text-xs">
              <thead className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-3.5">Reference</th>
                  <th className="py-3 px-3.5">Employee</th>
                  <th className="py-3 px-3.5">Category</th>
                  <th className="py-3 px-3 text-center">Volume</th>
                  <th className="py-3 px-3.5 text-right">Daily Rate</th>
                  <th className="py-3 px-3.5 text-right">Gross Payout</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-center">Payroll</th>
                  <th className="py-3 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {encashmentsList.map((item) => {
                  const emp = item.employeeId || {};
                  const type = item.leaveTypeId || {};
                  const badge = STATUS_CONFIG[item.status] || STATUS_CONFIG.pending;
                  const StatusIcon = badge.icon;
                  const payBadge = PAYMENT_STATUS_CONFIG[item.paymentStatus] || PAYMENT_STATUS_CONFIG.unpaid;

                  const isOwnClaim = String(emp._id || emp) === myEmployeeId;
                  const canCancelClaim = item.status === 'pending' && (isOwnClaim || isSuperAdmin);
                  const canDecideClaim = canDecide && item.status === 'pending' && (isSuperAdmin || !isOwnClaim);

                  return (
                    <tr
                      key={item._id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Reference No */}
                      <td className="py-3.5 px-3.5">
                        <button
                          type="button"
                          onClick={() => setInspectingId(item._id)}
                          className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                          title="Inspect Dossier"
                        >
                          {item.referenceNo || 'ENC-PENDING'}
                        </button>
                        <div className="text-[10px] text-slate-400">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                        </div>
                      </td>

                      {/* Employee */}
                      <td className="py-3.5 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <PersonAvatar name={emp.name} src={emp.avatar} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[160px]" title={emp.name}>
                              {emp.name || 'Staff Member'}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              {emp.employeeCode || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3.5 px-3.5 text-slate-700 dark:text-slate-300 font-medium">
                        {type.name || 'Annual Leave'}
                      </td>

                      {/* Days */}
                      <td className="py-3.5 px-3 text-center font-bold text-slate-900 dark:text-white">
                        {item.days} {item.days === 1 ? 'day' : 'days'}
                      </td>

                      {/* Daily Rate */}
                      <td className="py-3.5 px-3.5 text-right text-slate-700 dark:text-slate-300 font-mono">
                        PKR {((item.dailyRatePaisa || 0) / 100).toLocaleString()}
                      </td>

                      {/* Total Payout */}
                      <td className="py-3.5 px-3.5 text-right font-extrabold text-[#00C471] font-mono">
                        PKR {((item.totalAmountPaisa || 0) / 100).toLocaleString()}
                      </td>

                      {/* Workflow Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                            badge.bg
                          )}
                        >
                          <StatusIcon className="w-3 h-3" />
                          {badge.label}
                        </span>
                      </td>

                      {/* Payment Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border',
                            payBadge.bg
                          )}
                        >
                          <CreditCard className="w-3 h-3" />
                          {payBadge.label}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Inspect Dossier Action */}
                          <button
                            type="button"
                            onClick={() => setInspectingId(item._id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Inspect Audit Dossier"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Withdraw Claim Action (Applicant / Admin) */}
                          {canCancelClaim && (
                            <button
                              type="button"
                              onClick={() => setCancellingClaim(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50 text-[11px] font-semibold transition-colors cursor-pointer"
                              title="Withdraw Encashment Claim"
                            >
                              <Undo2 className="w-3 h-3" />
                              <span>Withdraw</span>
                            </button>
                          )}

                          {/* HR / Admin Approval Actions */}
                          {canDecideClaim && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDecide(item._id, 'approve')}
                                disabled={isDeciding}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-[#00C471] hover:text-[#049856] border border-emerald-200 dark:border-emerald-800/50 text-[11px] font-bold transition-colors cursor-pointer"
                                title="Approve Encashment"
                              >
                                <Check className="w-3 h-3" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingClaim(item);
                                  setRejectReason('');
                                }}
                                disabled={isDeciding}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/50 text-[11px] font-semibold transition-colors cursor-pointer"
                                title="Reject Claim"
                              >
                                <X className="w-3 h-3" />
                                <span>Reject</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Server-Side Pagination Bar */}
        {encashmentsList.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
            {/* Left: Range and Limit Selector */}
            <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
              <div>
                Showing{' '}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {startRecord}
                </span>{' '}
                to{' '}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {endRecord}
                </span>{' '}
                of{' '}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {meta.total}
                </span>{' '}
                claims
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
                <label htmlFor="encashment-page-limit" className="font-medium">
                  View per page:
                </label>
                <Select
                  id="encashment-page-limit"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer shadow-2xs"
                >
                  <option value={10}>10 per page</option>
                  <option value={25}>25 per page</option>
                  <option value={50}>50 per page</option>
                  <option value={100}>100 per page</option>
                </Select>
              </div>
            </div>

            {/* Right: Chevrons & Page Pills */}
            <div className="flex items-center gap-1.5 self-end sm:self-auto">
              <button
                type="button"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1 font-semibold cursor-pointer shadow-2xs"
                title="Previous Page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Prev</span>
              </button>

              <div className="flex items-center gap-1">
                {getPageNumbers(page, totalPages).map((p, idx) =>
                  p === '...' ? (
                    <span key={`ellipsis-${idx}`} className="px-1.5 text-slate-400 select-none">
                      …
                    </span>
                  ) : (
                    <button
                      key={`page-${p}`}
                      type="button"
                      onClick={() => setPage(p)}
                      disabled={isFetching}
                      className={cn(
                        'w-8 h-8 rounded-xl text-xs font-semibold transition-all flex items-center justify-center cursor-pointer border',
                        page === p
                          ? 'bg-[#00C471] text-white border-emerald-500 shadow-xs shadow-emerald-500/25'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      )}
                    >
                      {p}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                disabled={page >= totalPages || isFetching}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1 font-semibold cursor-pointer shadow-2xs"
                title="Next Page"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 1. Request Modal */}
      <EncashmentRequestModal
        isOpen={isRequestModalOpen}
        onClose={() => setIsRequestModalOpen(false)}
        selectedYear={selectedYear}
        onSuccess={() => {
          refetch();
          refetchPendingBadge?.();
          refetchBalance?.();
          refetchPreview?.();
        }}
      />

      {/* 2. Audit Dossier Modal */}
      <EncashmentDossierModal
        isOpen={Boolean(inspectingId)}
        encashmentId={inspectingId}
        onClose={() => setInspectingId(null)}
      />

      {/* 3. Withdrawal / Cancellation Modal */}
      <EncashmentCancelModal
        isOpen={Boolean(cancellingClaim)}
        encashment={cancellingClaim}
        onClose={() => setCancellingClaim(null)}
        onSuccess={() => {
          refetch();
          refetchPendingBadge?.();
          refetchBalance?.();
          refetchPreview?.();
        }}
      />

      {/* 4. Rejection Justification Modal */}
      <ConfirmDialog
        isOpen={Boolean(rejectingClaim)}
        isDestructive
        icon={XCircle}
        title="Reject Leave Encashment Claim"
        confirmText="Confirm Rejection"
        isLoading={isDeciding}
        onCancel={() => {
          setRejectingClaim(null);
          setRejectReason('');
        }}
        onConfirm={() => handleDecide(rejectingClaim._id, 'reject', rejectReason)}
        message={
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Rejecting this claim will immediately restore{' '}
              <strong className="text-slate-900 dark:text-white font-bold">
                {rejectingClaim?.days} day(s)
              </strong>{' '}
              back to{' '}
              <strong className="text-slate-900 dark:text-white font-bold">
                {rejectingClaim?.employeeId?.name || 'the employee'}&apos;s
              </strong>{' '}
              available leave balance.
            </p>
            <div>
              <label
                htmlFor="encashment-reject-reason"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Mandatory Rejection Reason (min 5 characters) <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="encashment-reject-reason"
                rows={3}
                maxLength={500}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Quota allocation audit in progress, please reapply after fiscal reconciliation"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400 resize-none"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>{rejectReason.trim().length >= 5 ? '✓ Valid justification' : 'Min 5 characters required'}</span>
                <span>{rejectReason.length}/500</span>
              </div>
            </div>
          </div>
        }
      />
    </div>
  );
}

export default EncashmentPage;
