/**
 * @file PayrollRunsPage.jsx
 * @description Payroll Overview: the year's payroll at a glance (from the server summary, across all
 * runs, not just this page) and every monthly run with its stage. payroll.run:all generates runs,
 * payroll.manage:all archives/restores them, only Super Admin deletes archived runs permanently.
 */

import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Play, Users, Archive, RotateCcw, Trash2, ChevronDown, ArrowRight, Wallet, Hourglass, CalendarClock, Receipt, FileText } from 'lucide-react';
import {
  useGetPayrollRunsQuery,
  useDeletePayrollRunMutation,
  useRestorePayrollRunMutation,
  usePermanentDeletePayrollRunMutation
} from '../payrollApi.js';
import { PrePayrollAuditModal } from '../components/PrePayrollAuditModal.jsx';
import { MONTHS, formatPkr, RunStatusBadge, MonthStamp, Pager } from '../components/PayrollParts.jsx';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { PermissionDeniedState } from '../../../components/common/PermissionDeniedState.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const LIMIT = 12;

function SummaryCard({ icon: Icon, label, value, hint, tone = 'slate' }) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
  };
  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
      <div className="flex items-center gap-2.5">
        <span className={cn('w-9 h-9 rounded-xl flex items-center justify-center', tones[tone])}>
          <Icon style={{ width: 18, height: 18 }} />
        </span>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      </div>
      <p className="mt-3 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

function PayrollRunsView() {
  const { canScope, isSuperAdmin } = usePermission();
  const canGenerate = canScope('payroll.run', 'all');
  const canManage = canScope('payroll.manage', 'all');
  const navigate = useNavigate();

  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [tab, setTab] = useState('all'); // all | draft | review | approved | paid | archive
  const [page, setPage] = useState(1);
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const isArchiveTab = tab === 'archive';
  // currentData: a new tab/year/page never shows the previous list while loading
  const { currentData: data, isFetching, refetch } = useGetPayrollRunsQuery({
    page,
    limit: LIMIT,
    year,
    status: !isArchiveTab && tab !== 'all' ? tab : undefined,
    archived: isArchiveTab ? 'true' : 'false'
  });
  const isLoading = isFetching && !data;
  const runs = data?.data || [];
  const total = data?.meta?.totalDocs ?? runs.length;
  const summary = data?.summary;

  const [archiveRun, { isLoading: isArchiving }] = useDeletePayrollRunMutation();
  const [restoreRun, { isLoading: isRestoring }] = useRestorePayrollRunMutation();
  const [deleteRun, { isLoading: isDeleting }] = usePermanentDeletePayrollRunMutation();

  const label = (r) => (r ? `${MONTHS[r.month - 1]} ${r.year}` : '');
  const run = async (promise, success, close) => {
    try {
      await promise.unwrap();
      toast.success(success);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Something went wrong');
    } finally {
      close();
    }
  };

  const changeTab = (id) => {
    setTab(id);
    setPage(1);
  };

  const pendingRuns = summary ? summary.runs.draft + summary.runs.review + summary.runs.approved : 0;
  const tabs = [
    { id: 'all', label: 'All runs', count: summary ? pendingRuns + summary.runs.paid : null },
    { id: 'draft', label: 'Draft', count: summary?.runs.draft },
    { id: 'review', label: 'In review', count: summary?.runs.review },
    { id: 'approved', label: 'Approved', count: summary?.runs.approved },
    { id: 'paid', label: 'Paid', count: summary?.runs.paid },
    ...(canManage ? [{ id: 'archive', label: 'Archive', count: data?.archivedCount }] : [])
  ];

  const RunSummary = ({ r }) =>
    r ? (
      <div className="flex items-center gap-3">
        <MonthStamp month={r.month} year={r.year} muted={r.isDeleted} />
        <div className="min-w-0 text-xs">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{label(r)}</p>
          <p className="text-slate-500">
            {r.totalEmployees ?? 0} employees · net {formatPkr(r.totalNetPay)}
          </p>
          <div className="mt-1">
            <RunStatusBadge status={r.status} />
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="space-y-6">
      <BackButton fallback="/" />
      <PageHeader
        title="Payroll Overview"
        subtitle="Monthly payroll runs: from draft to paid, with what was paid out this year."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Select
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Year"
                className="appearance-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl pl-3 pr-8 h-9 hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 shadow-xs cursor-pointer"
              >
                {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </Select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            {canManage && (
              <Link
                to="/payroll/payslip-template"
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Slip template
              </Link>
            )}
            {canGenerate && (
              <button
                type="button"
                onClick={() => setIsGenerateOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                Run payroll
              </button>
            )}
          </div>
        }
      />

      {/* Year at a glance (server-side, all runs of the year) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <SummaryCard icon={Wallet} tone="emerald" label={`Paid out in ${year}`} value={formatPkr(summary?.paidNetPaisa, { compact: true })} hint={summary ? `${summary.runs.paid} paid run(s) · net to employees` : ' '} />
        <SummaryCard icon={Receipt} tone="sky" label="Tax withheld" value={formatPkr(summary?.paidTaxPaisa, { compact: true })} hint="On paid runs this year" />
        <SummaryCard icon={Hourglass} tone="amber" label="Waiting to be paid" value={formatPkr(summary?.pendingNetPaisa, { compact: true })} hint={`${pendingRuns} run(s) in draft, review or approved`} />
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <CalendarClock style={{ width: 18, height: 18 }} />
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Latest run</span>
          </div>
          {summary?.latest ? (
            <button
              type="button"
              onClick={() => navigate(`/payroll/runs/${summary.latest._id}`)}
              className="mt-3 group w-full text-left cursor-pointer"
            >
              <p className="text-lg font-extrabold text-slate-900 dark:text-white group-hover:text-emerald-600">{label(summary.latest)}</p>
              <div className="mt-1 flex items-center gap-2">
                <RunStatusBadge status={summary.latest.status} />
                <span className="text-xs text-emerald-600 inline-flex items-center gap-0.5">
                  Open <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </button>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No runs in {year} yet</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <div role="tablist" aria-label="Run stage" className="flex items-center gap-1 overflow-x-auto scrollbar-none p-1 bg-slate-100/80 dark:bg-slate-800/60 rounded-xl w-fit max-w-full">
          {tabs.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => changeTab(t.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer',
                  on
                    ? t.id === 'archive'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'bg-[#00C471] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800'
                )}
              >
                {t.label}
                {t.count != null && (
                  <span className={cn('min-w-5 px-1.5 rounded-full text-[10px] font-bold tabular-nums leading-4', on ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {isArchiveTab && (
          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
            Archived runs are hidden from employees. Restore one to bring it back, or (Super Admin) delete it for good, which also returns its encashments, loan
            installments and expense claims to the queue.
          </p>
        )}

        {isLoading ? (
          <ScreenSkeleton variant="table" title="Payroll runs" message="Loading payroll runs…" rows={4} />
        ) : runs.length === 0 ? (
          <div className="py-16 text-center">
            <span className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-[#00C471] flex items-center justify-center">
              {isArchiveTab ? <Archive className="w-6 h-6" /> : <CalendarClock className="w-6 h-6" />}
            </span>
            <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              {isArchiveTab ? 'The archive is empty' : `No ${tab === 'all' ? '' : `${tabs.find((t) => t.id === tab)?.label.toLowerCase()} `}runs in ${year}`}
            </h4>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {canGenerate && !isArchiveTab ? 'Lock the month’s attendance, then use "Run payroll" to calculate it.' : 'Payroll runs your team creates will show up here.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="py-3 pl-4 pr-3">Month</th>
                    <th className="py-3 px-3">Stage</th>
                    <th className="py-3 px-3 text-right">Employees</th>
                    <th className="py-3 px-3 text-right">Gross</th>
                    <th className="py-3 px-3 text-right">Tax</th>
                    <th className="py-3 px-3 text-right">Net pay</th>
                    <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {runs.map((r) => (
                    <tr key={r._id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          <MonthStamp month={r.month} year={r.year} muted={isArchiveTab} />
                          <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">{label(r)}</p>
                            <p className="text-[11px] text-slate-400">
                              {r.payDate ? `Pay date ${new Date(r.payDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}` : `Created ${new Date(r.createdAt).toLocaleDateString('en-GB')}`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <RunStatusBadge status={r.status} />
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {r.totalEmployees ?? 0}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatPkr(r.totalGrossPay)}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">{formatPkr(r.totalTaxWithheld)}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-sm font-bold text-slate-900 dark:text-white">{formatPkr(r.totalNetPay)}</td>
                      <td className="py-3 pl-3 pr-4">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {isArchiveTab ? (
                            canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setRestoreTarget(r)}
                                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                                </button>
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(r)}
                                    aria-label={`Delete ${label(r)} permanently`}
                                    title="Delete permanently"
                                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => navigate(`/payroll/runs/${r._id}`)}
                                className="h-8 px-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-600 cursor-pointer"
                              >
                                Open <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              {canManage && r.status !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => setArchiveTarget(r)}
                                  aria-label={`Archive ${label(r)}`}
                                  title="Archive"
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-amber-600 hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} limit={LIMIT} total={total} onPage={setPage} />
          </>
        )}
      </section>

      <PrePayrollAuditModal
        isOpen={isGenerateOpen}
        onClose={() => setIsGenerateOpen(false)}
        onSuccess={(createdRunId) => {
          refetch();
          if (createdRunId) navigate(`/payroll/runs/${createdRunId}`);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        icon={Archive}
        confirmVariant="warning"
        title="Archive this payroll run?"
        message="Its payslips are hidden from employees. If you run payroll for this month again, the encashments it held move to the new run. You can restore it while no other run exists for this month."
        details={<RunSummary r={archiveTarget} />}
        confirmText="Archive run"
        isLoading={isArchiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => run(archiveRun(archiveTarget._id), `${label(archiveTarget)} archived`, () => setArchiveTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        icon={RotateCcw}
        title="Restore this payroll run?"
        message="Its payslips become visible to employees again."
        details={<RunSummary r={restoreTarget} />}
        confirmText="Restore run"
        isLoading={isRestoring}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => run(restoreRun(restoreTarget._id), `${label(restoreTarget)} restored`, () => setRestoreTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        icon={Trash2}
        confirmVariant="danger"
        title="Delete this payroll run forever?"
        message="All its payslips are deleted. Encashments, loan installments and expense claims it settled go back to the queue for the next run. This cannot be undone."
        details={<RunSummary r={deleteTarget} />}
        requireText="DELETE"
        confirmText="Delete forever"
        isLoading={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => run(deleteRun(deleteTarget._id), `${label(deleteTarget)} deleted`, () => setDeleteTarget(null))}
      />
    </div>
  );
}

/** Frontend can() ignores scope, so an own-scope grant would open an empty page backed by 403s. */
export function PayrollRunsPage() {
  const { canScope } = usePermission();
  if (!(canScope('payroll.view', 'all') || canScope('payroll.manage', 'all'))) {
    return (
      <div className="p-8">
        <PermissionDeniedState permission="payroll.view (all)" reason="This page shows company-wide payroll. You need company-wide payroll access." />
      </div>
    );
  }
  return <PayrollRunsView />;
}

export default PayrollRunsPage;
