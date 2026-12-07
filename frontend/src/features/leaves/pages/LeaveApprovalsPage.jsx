/**
 * @file LeaveApprovalsPage.jsx
 * @description Supervisor & HR Multi-Tier Leave Approval Queue & Comprehensive History with Delegation Support.
 *
 * SPECIFICATION & THEME:
 * - Module: M6 Leave & Holidays (BUILD-GUIDE Rows 6.6 & 6.7)
 * - Features: Status tabs (Pending, All, Approved, Rejected, Cancelled), Live search by employee name or email,
 *             Applicant Dossier Audit, Quick Approve/Reject, Attachment Inspector, Decision Notes & Audit Trail.
 * - Theme: ELVARA Emerald Design System (100% Light & Dark Mode Compatible)
 */

import React, { useState } from "react";
import { useSelector } from "react-redux";
import {
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  ExternalLink,
  ShieldCheck,
  UserCheck,
  AlertCircle,
  RefreshCw,
  Check,
  X,
  BarChart3,
  Search,
  Mail,
  History,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import { PersonAvatar } from "../../../components/common/Person.jsx";
import { PageHeader } from "../../../components/common/PageHeader.jsx";
import { ScreenSkeleton } from "../../../components/common/ScreenSkeleton.jsx";
import { LeaveDecideModal } from "../components/LeaveDecideModal.jsx";
import { useGetPendingApprovalsQuery } from "../leavesApi.js";
import { usePermission } from "../../../hooks/usePermission.js";
import { cn } from "../../../lib/utils.js";
import { openSecureFile } from "../../../utils/fileHelper.js";
import { Select } from '../../../components/common/Select.jsx';

const asDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`) : null);
const fmtDay = (d) => asDate(d)?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) || "—";
const fmtWeekday = (d) => asDate(d)?.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }) || "";

function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 3) {
    return [1, 2, 3, 4, "...", totalPages];
  }
  if (currentPage >= totalPages - 2) {
    return [
      1,
      "...",
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ];
  }
  return [
    1,
    "...",
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "...",
    totalPages,
  ];
}

const STATUS_TABS = [
  { id: "pending", label: "Pending Queue", icon: Clock },
  { id: "all", label: "All History", icon: History },
  { id: "approved", label: "Approved", icon: CheckCircle2 },
  { id: "rejected", label: "Rejected", icon: XCircle },
  { id: "cancelled", label: "Cancelled", icon: AlertCircle },
];

const STATUS_BADGES = {
  approved: {
    bg: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
    icon: CheckCircle2,
    label: "Approved",
  },
  pending: {
    bg: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
    icon: Clock,
    label: "Pending",
  },
  rejected: {
    bg: "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60",
    icon: XCircle,
    label: "Rejected",
  },
  cancelled: {
    bg: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    icon: AlertCircle,
    label: "Cancelled",
  },
};

export function LeaveApprovalsPage() {
  const { can } = usePermission();
  const user = useSelector((state) => state.auth?.user);
  const userRoles = (user?.roles || []).map((r) =>
    typeof r === "string" ? r : r?.name,
  );
  const isSuperAdmin = userRoles.includes("Super Admin");
  const isHR = userRoles.includes("HR Manager");
  const canApproveLeaves = isSuperAdmin || can("leave.approve");

  const [activeTab, setActiveTab] = useState("pending");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [modalAction, setModalAction] = useState("approve");
  const [isDecideModalOpen, setIsDecideModalOpen] = useState(false);

  // 1. Live counter for Pending queue badge
  const {
    data: pendingBadgeRes,
    isFetching: isBadgeFetching,
    refetch: refetchPendingBadge,
  } = useGetPendingApprovalsQuery({
    status: "pending",
    limit: 1,
  });
  const pendingCount =
    pendingBadgeRes?.meta?.total ?? pendingBadgeRes?.data?.length ?? 0;

  // 2. Active data query with selected status filter, search, and pagination
  const {
    data: response,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useGetPendingApprovalsQuery({
    status: activeTab,
    search: searchTerm.trim() || undefined,
    page,
    limit,
  });
  const leavesList = response?.data || [];
  const meta = response?.meta || {
    page: 1,
    limit,
    total: leavesList.length,
    totalPages: 1,
  };
  const total = meta.total ?? leavesList.length;
  const totalPages = Math.max(1, meta.totalPages ?? Math.ceil(total / limit));
  const startRecord = total === 0 ? 0 : (page - 1) * limit + 1;
  const endRecord = Math.min(page * limit, total);
  const isRefreshing = isFetching || isBadgeFetching;

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setPage(1);
  };

  const handleSearchChange = (val) => {
    setSearchTerm(val);
    setPage(1);
  };

  const handleOpenDecision = (leave, action = "approve") => {
    setSelectedLeave(leave);
    setModalAction(action);
    setIsDecideModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Leave Approvals"
        subtitle="Requests waiting for your decision, and the history of every request you can see."
        badge={`${pendingCount} Pending Review`}
      />

      {/* Main Approvals Table Container */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5">
        {/* Top Control Bar: Status Tabs & Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-slate-100/80 dark:bg-slate-800/60 rounded-2xl shrink-0 scrollbar-none">
            {STATUS_TABS.map((tab) => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    "px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap border",
                    isActive
                      ? "bg-[#00C471] text-white border-emerald-500 shadow-xs shadow-emerald-500/25"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-transparent hover:bg-white/50 dark:hover:bg-slate-700/40",
                  )}
                >
                  <TabIcon
                    className={cn(
                      "w-3.5 h-3.5 transition-colors",
                      isActive
                        ? "text-white"
                        : "text-slate-400 dark:text-slate-500",
                    )}
                  />
                  <span>{tab.label}</span>
                  {tab.id === "pending" && pendingCount > 0 && (
                    <span
                      className={cn(
                        "px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none transition-colors",
                        isActive
                          ? "bg-white/25 text-white"
                          : "bg-amber-500 text-white",
                      )}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Controls: Search & Refresh */}
          <div className="flex items-center gap-2.5 w-full lg:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search by name, email, or code..."
                className="w-full bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs rounded-xl pl-9 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all h-9"
              />
              {searchTerm && (
                <button
                  onClick={() => handleSearchChange("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={() => {
                refetch();
                refetchPendingBadge?.();
              }}
              disabled={isRefreshing}
              className="h-9 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
              title="Refresh Queue & Records"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-emerald-500" : ""}`}
              />
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </button>
          </div>
        </div>

        {/* Content Table / States */}
        {isLoading ? (
          <div className="p-6">
            <ScreenSkeleton
              variant="table"
              title="Leave Approvals Queue"
              message="Auditing employee leave dossiers, supervisor tiers, and attached medical certificates..."
              rows={5}
            />
          </div>
        ) : isError ? (
          <div className="py-12 text-center text-rose-500 text-xs">
            Failed to load leave records. Please check permissions or network
            connection.
          </div>
        ) : leavesList.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              {searchTerm ? (
                <Search className="w-7 h-7" />
              ) : (
                <CheckCircle2 className="w-7 h-7" />
              )}
            </div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {searchTerm
                ? `No leaves found matching "${searchTerm}"`
                : activeTab === "pending"
                  ? "All caught up!"
                  : `No ${activeTab} leave records found.`}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchTerm
                ? "Try searching with a different employee name, email address, or leave type code."
                : activeTab === "pending"
                  ? "There are no pending leave requests requiring your review."
                  : "No historical leave applications recorded for this status."}
            </p>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="mt-2 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Clear Search Filter
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Leave dates</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Message</th>
                  <th className="py-3 px-4">Approval</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leavesList.map((leave) => {
                  const applicant = leave.employeeId || {};
                  const type = leave.leaveTypeId || {};
                  const chain = [...(leave.approvalChain || [])].sort((x, y) => x.step - y.step);
                  const current = chain.find((s) => s.status === "pending");
                  const badge = STATUS_BADGES[leave.status] || STATUS_BADGES.pending;
                  const StatusIcon = badge.icon;
                  const single = leave.startDate?.slice(0, 10) === leave.endDate?.slice(0, 10);
                  const half = leave.halfDay && leave.halfDay !== "none" ? (leave.halfDay === "first_half" ? "First half" : "Second half") : null;

                  return (
                    <tr key={leave._id} className="align-middle hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <PersonAvatar name={applicant.name} src={applicant.avatar} size="md" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]" title={applicant.name}>{applicant.name || "Employee"}</p>
                            <p className="text-[11px] text-slate-500 font-mono">{applicant.employeeCode || "—"}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {fmtDay(leave.startDate)}{single ? "" : ` – ${fmtDay(leave.endDate)}`}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {fmtWeekday(leave.startDate)}{single ? "" : ` to ${fmtWeekday(leave.endDate)}`} ·{" "}
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">{leave.days} day{leave.days === 1 ? "" : "s"}</span>
                          {half ? ` · ${half}` : ""}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{type.name || "Leave"}</p>
                        {leave.attachmentUrl && (
                          <button type="button" onClick={() => openSecureFile(leave.attachmentUrl)} className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                            <FileText className="w-3 h-3" /> Attachment
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-[260px]">
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-2 whitespace-pre-line" title={leave.reason}>{leave.reason || "—"}</p>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1 mb-1" aria-hidden="true">
                          {chain.map((s) => (
                            <span
                              key={s.step}
                              className={cn(
                                "h-1.5 w-6 rounded-full",
                                s.status === "approved" ? "bg-[#00C471]" : s.status === "rejected" ? "bg-rose-500" : s === current ? "bg-amber-400" : "bg-slate-200 dark:bg-slate-700",
                              )}
                            />
                          ))}
                        </div>
                        {leave.status === "pending" ? (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            Step {current?.step} of {chain.length}: <span className="font-semibold">{current?.approverRole}</span>
                          </p>
                        ) : (
                          <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap", badge.bg)}>
                            <StatusIcon className="w-3 h-3" /> {badge.label}
                            {leave.decisionBy?.name ? <span className="font-normal">by {leave.decisionBy.name}</span> : null}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {leave.canDecide ? (
                          <button
                            type="button"
                            onClick={() => handleOpenDecision(leave, "approve")}
                            className="h-8 px-3.5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Review & decide
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenDecision(leave, "approve")}
                            className="h-8 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                            title={leave.status === "pending" ? "View only until it reaches your step" : "View details"}
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination & View-Per-Page Controls */}
        {!isLoading && meta.total > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {/* Left: Range and View Per Page */}
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
              <div>
                Showing{" "}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {startRecord}
                </span>{" "}
                to{" "}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {endRecord}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {meta.total}
                </span>{" "}
                requests
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">
                  •
                </span>
                <label
                  htmlFor="leave-page-limit"
                  className="text-slate-500 dark:text-slate-400 font-medium"
                >
                  View per page:
                </label>
                <Select
                  id="leave-page-limit"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer shadow-2xs"
                >
                  <option value={10}>10 per page</option>
                  <option value={25}>25 per page</option>
                  <option value={50}>50 per page</option>
                  <option value={100}>100 per page</option>
                </Select>
              </div>
            </div>

            {/* Right: Pagination Controls */}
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

              {/* Page Pill Buttons */}
              <div className="flex items-center gap-1">
                {getPageNumbers(page, totalPages).map((p, idx) =>
                  p === "..." ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-1.5 text-slate-400 select-none"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={`page-${p}`}
                      type="button"
                      onClick={() => setPage(p)}
                      disabled={isFetching}
                      className={cn(
                        "w-8 h-8 rounded-xl text-xs font-semibold transition-all flex items-center justify-center cursor-pointer border",
                        page === p
                          ? "bg-[#00C471] text-white border-emerald-500 shadow-xs shadow-emerald-500/25"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700",
                      )}
                    >
                      {p}
                    </button>
                  ),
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

      {/* Decision Modal Component */}
      <LeaveDecideModal
        isOpen={isDecideModalOpen}
        onClose={() => {
          setIsDecideModalOpen(false);
          refetch();
          refetchPendingBadge();
        }}
        leave={selectedLeave}
        initialAction={modalAction}
      />
    </div>
  );
}

export default LeaveApprovalsPage;
