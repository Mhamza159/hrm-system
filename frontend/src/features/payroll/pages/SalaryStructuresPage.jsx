/**
 * @file SalaryStructuresPage.jsx
 * @description Each employee's monthly pay. Payroll pays the active structure; employees without one
 * are skipped by payroll (and can't encash leave), so they are surfaced first. payroll.manage:all
 * assigns and revises; nobody but Super Admin can change their own pay (enforced by the API too).
 */

import React, { useState } from 'react';
import { Plus, Search, X, TrendingUp, History, Wallet, Users, UserX, ArrowRight } from 'lucide-react';
import { useGetSalaryStructuresQuery, useGetSalarySummaryQuery } from '../payrollApi.js';
import { SalaryFormModal } from '../components/SalaryFormModal.jsx';
import { SalaryRevisionModal } from '../components/SalaryRevisionModal.jsx';
import { SalaryHistoryModal, StatutoryChips } from '../components/SalaryHistoryModal.jsx';
import { formatPkr, Pager } from '../components/PayrollParts.jsx';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { PermissionDeniedState } from '../../../components/common/PermissionDeniedState.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { cn } from '../../../lib/utils.js';

const LIMIT = 20;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

function SalaryStructuresView() {
  const { canScope, isSuperAdmin } = usePermission();
  const { user } = useAuth();
  const canManage = canScope('payroll.manage', 'all');
  const myEmployeeId = String(user?.employeeId?._id || user?.employeeId || '');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('active'); // active | superseded
  const [assignFor, setAssignFor] = useState(null); // { id } or {} for a free pick
  const [revising, setRevising] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [showAllMissing, setShowAllMissing] = useState(false);

  const { currentData: data, isFetching, refetch } = useGetSalaryStructuresQuery({
    page,
    limit: LIMIT,
    search: search.trim() || undefined,
    status: tab
  });
  const { data: summaryRes, refetch: refetchSummary } = useGetSalarySummaryQuery(undefined, { skip: !canManage });
  const summary = summaryRes?.data;
  const isLoading = isFetching && !data;
  const rows = data?.data || [];
  const total = data?.meta?.totalDocs ?? rows.length;

  const missing = summary?.unassigned || [];
  const shownMissing = showAllMissing ? missing : missing.slice(0, 6);

  return (
    <div className="space-y-6">
      <BackButton fallback="/payroll/runs" />
      <PageHeader
        title="Salary Structures"
        subtitle="Monthly pay for each employee. Payroll uses the active structure."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <RefreshButton
              onRefresh={() => {
                refetch();
                if (canManage) refetchSummary();
              }}
              isFetching={isFetching}
            />
            {canManage && (
              <button
                type="button"
                onClick={() => setAssignFor({})}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Assign salary
              </button>
            )}
          </div>
        }
      />

      {canManage && summary && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Wallet className="w-4 h-4 text-[#00C471]" /> Monthly payroll (gross)
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{formatPkr(summary.monthlyGrossPaisa)}</p>
            <p className="text-xs text-slate-500">Basic {formatPkr(summary.monthlyBasicPaisa)} · before tax and deductions</p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Users className="w-4 h-4 text-sky-500" /> Employees with a salary
            </p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
              {summary.activeEmployees - summary.unassignedCount}
              <span className="text-base font-semibold text-slate-400"> / {summary.activeEmployees}</span>
            </p>
            <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#00C471] rounded-full"
                style={{ width: `${summary.activeEmployees ? ((summary.activeEmployees - summary.unassignedCount) / summary.activeEmployees) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div
            className={cn(
              'rounded-2xl border p-5 shadow-xs',
              summary.unassignedCount ? 'border-amber-200 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/30' : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900'
            )}
          >
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <UserX className={cn('w-4 h-4', summary.unassignedCount ? 'text-amber-600' : 'text-slate-400')} /> Without a salary
            </p>
            <p className={cn('mt-2 text-2xl font-extrabold tabular-nums', summary.unassignedCount ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
              {summary.unassignedCount}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">{summary.unassignedCount ? 'Skipped by payroll until assigned' : 'Everyone is covered'}</p>
          </div>
        </section>
      )}

      {canManage && missing.length > 0 && (
        <section aria-labelledby="missing-title" className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-5 shadow-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="missing-title" className="text-sm font-bold text-slate-900 dark:text-white">
              {missing.length} employee{missing.length === 1 ? '' : 's'} won’t be paid
            </h2>
            <p className="text-xs text-slate-500">They have no active salary, so payroll skips them and they can’t encash leave.</p>
          </div>
          <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {shownMissing.map((e) => (
              <li key={e._id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2">
                <span className="flex items-center gap-2.5 min-w-0">
                  <PersonAvatar name={e.name} src={e.avatar} size="sm" />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">{e.name}</span>
                    <span className="block text-[11px] text-slate-500 truncate">{[e.employeeCode, e.departmentId?.name].filter(Boolean).join(' · ')}</span>
                  </span>
                </span>
                {(isSuperAdmin || String(e._id) !== myEmployeeId) && (
                  <button
                    type="button"
                    onClick={() => setAssignFor({ id: e._id })}
                    className="shrink-0 h-7 px-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    Assign <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {missing.length > 6 && (
            <button type="button" onClick={() => setShowAllMissing((v) => !v)} className="mt-3 text-xs font-semibold text-emerald-600 hover:underline cursor-pointer">
              {showAllMissing ? 'Show fewer' : `Show all ${missing.length}`}
            </button>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div role="tablist" aria-label="Salary status" className="flex items-center gap-1 p-1 bg-slate-100/80 dark:bg-slate-800/60 rounded-xl w-fit">
            {[
              { id: 'active', label: 'Current' },
              { id: 'superseded', label: 'Previous' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setPage(1);
                }}
                className={cn(
                  'px-3 h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                  tab === t.id ? 'bg-[#00C471] text-white shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or employee code"
              aria-label="Search salaries"
              className="w-full h-9 pl-9 pr-8 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <ScreenSkeleton variant="table" title="Salary structures" message="Loading salaries…" rows={5} />
        ) : rows.length === 0 ? (
          <div className="py-16 text-center">
            <span className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-[#00C471] flex items-center justify-center">
              <Wallet className="w-6 h-6" />
            </span>
            <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
              {search ? `Nothing matches "${search}"` : tab === 'active' ? 'No salaries assigned yet' : 'No earlier salaries yet'}
            </h4>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
              {search ? 'Try a different name or employee code.' : tab === 'active' ? 'Use "Assign salary" to set someone’s monthly pay.' : 'When a salary is revised, the old one appears here.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="py-3 pl-4 pr-3">Employee</th>
                    <th className="py-3 px-3">{tab === 'active' ? 'Since' : 'Was paid from'}</th>
                    <th className="py-3 px-3 text-right">Basic</th>
                    <th className="py-3 px-3 text-right">Allowances</th>
                    <th className="py-3 px-3 text-right">Gross / month</th>
                    <th className="py-3 px-3">Deductions</th>
                    <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((s) => {
                    const emp = s.employeeId || {};
                    const isOwn = String(emp._id) === myEmployeeId;
                    const canRevise = canManage && s.status === 'active' && (isSuperAdmin || !isOwn);
                    return (
                      <tr key={s._id} className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-3">
                            <PersonAvatar name={emp.name} src={emp.avatar} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-[220px]">
                                {emp.name || 'Unnamed'}
                                {isOwn && <span className="ml-1.5 text-[10px] font-semibold text-slate-400">(you)</span>}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate max-w-[240px]">
                                {[emp.employeeCode, emp.designationId?.title, emp.departmentId?.name].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {fmtDate(s.effectiveFrom)}
                          {new Date(s.effectiveFrom) > new Date() && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-[10px] font-semibold text-amber-700 dark:text-amber-300">Starts later</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatPkr(s.basicSalary)}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-500">{formatPkr((s.grossSalary || 0) - (s.basicSalary || 0))}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-sm font-bold text-slate-900 dark:text-white">{formatPkr(s.grossSalary)}</td>
                        <td className="py-3 px-3">
                          <StatutoryChips s={s} />
                        </td>
                        <td className="py-3 pl-3 pr-4">
                          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setHistoryFor(emp._id)}
                              aria-label={`Salary history of ${emp.name}`}
                              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-600 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" /> History
                            </button>
                            {canRevise && (
                              <button
                                type="button"
                                onClick={() => setRevising(s)}
                                aria-label={`Revise salary of ${emp.name}`}
                                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                              >
                                <TrendingUp className="w-3.5 h-3.5" /> Revise
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager page={page} limit={LIMIT} total={total} onPage={setPage} />
          </>
        )}
      </section>

      <SalaryHistoryModal employeeId={historyFor} onClose={() => setHistoryFor(null)} />

      <SalaryFormModal
        isOpen={Boolean(assignFor)}
        initialEmployeeId={assignFor?.id || ''}
        onClose={() => setAssignFor(null)}
        onSuccess={() => refetch()}
      />

      <SalaryRevisionModal
        isOpen={Boolean(revising)}
        currentStructure={revising}
        onClose={() => setRevising(null)}
        onSuccess={() => refetch()}
      />
    </div>
  );
}

/** Frontend can() ignores scope, so an own-scope grant would open an empty page backed by 403s. */
export function SalaryStructuresPage() {
  const { canScope } = usePermission();
  if (!(canScope('payroll.manage', 'all'))) {
    return (
      <div className="p-8">
        <PermissionDeniedState permission="payroll.manage (all)" reason="This page shows company-wide payroll. You need company-wide payroll access." />
      </div>
    );
  }
  return <SalaryStructuresView />;
}

export default SalaryStructuresPage;
