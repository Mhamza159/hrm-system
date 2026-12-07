/**
 * @file FinalSettlementPage.jsx
 * @description Exit settlements: who is leaving and ready to settle (with clearance), and every
 * settlement with its stage, filters and server-side paging. Amounts are worked out by the server.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ChevronDown, ArrowRight, UserRoundX, Wallet, CalendarClock } from 'lucide-react';
import { useGetSettlementEligibleQuery, useGetSettlementsQuery } from '../payrollApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { PermissionDeniedState } from '../../../components/common/PermissionDeniedState.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { Pager } from '../components/PayrollParts.jsx';
import { STATUS, EXIT_TYPES, SettlementStatus, ClearanceSummary, StartSettlementDialog, money, day, btn } from '../settlement/settlementParts.jsx';
import { cn } from '../../../lib/utils.js';
import { Select as ThemedSelect } from '../../../components/common/Select.jsx';

const LIMIT = 15;
const select =
  'h-9 appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-8 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#00C471]/40';

function Select({ label, value, onChange, children }) {
  return (
    <div className="relative">
      <ThemedSelect aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={select}>
        {children}
      </ThemedSelect>
      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    </div>
  );
}

function SettlementsView() {
  const { canScope } = usePermission();
  const canManage = canScope('payroll.manage', 'all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState('');
  const [exitType, setExitType] = useState('');
  const [dept, setDept] = useState('');
  const [page, setPage] = useState(1);
  const [starting, setStarting] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = { page, limit: LIMIT, ...(debounced && { search: debounced }), ...(status && { status }), ...(exitType && { exitType }), ...(dept && { departmentId: dept }) };
  const { currentData, isFetching, refetch } = useGetSettlementsQuery(params);
  const { data: eligibleData, isFetching: eligibleFetching, refetch: refetchEligible } = useGetSettlementEligibleQuery(undefined, { skip: !canManage });
  const { data: deptData } = useGetDepartmentsQuery({ limit: 200 });
  const docs = currentData?.data?.docs || [];
  const meta = currentData?.data?.meta;
  const summary = currentData?.data?.summary;
  const eligible = eligibleData?.data || [];
  const by = (s) => summary?.byStatus?.[s] || { count: 0, net: 0 };
  const filter = (fn) => (v) => {
    fn(v);
    setPage(1);
  };

  const stats = [
    { key: 'draft', label: 'Being prepared', n: by('draft').count + by('on_hold').count, hint: by('on_hold').count ? `${by('on_hold').count} on hold` : 'Drafts' },
    { key: 'pending_approval', label: 'Awaiting approval', n: by('pending_approval').count, hint: money(by('pending_approval').net) },
    { key: 'approved', label: 'Approved, not paid', n: by('approved').count, hint: money(by('approved').net), strong: by('approved').count > 0 },
    { key: 'paid', label: `Paid in ${new Date().getFullYear()}`, n: summary?.paidThisYear.count || 0, hint: money(summary?.paidThisYear.net) }
  ];

  return (
    <div className="space-y-5">
      <BackButton fallback="/payroll/runs" />
      <PageHeader
        title="Exit settlements"
        subtitle="Final dues for people leaving: salary to date, leave, gratuity and what they still owe."
        showClock={false}
        actions={
          <RefreshButton
            onRefresh={() => {
              refetch();
              if (canManage) refetchEligible();
            }}
            isFetching={isFetching || eligibleFetching}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {stats.map((s, i) => (
          <button
            key={s.key}
            type="button"
            onClick={() => filter(setStatus)(status === s.key ? '' : s.key)}
            aria-pressed={status === s.key}
            className={cn(
              'text-left px-4 py-3.5 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer',
              i % 2 === 1 && 'border-l',
              i >= 2 && 'max-lg:border-t',
              i === 2 && 'lg:border-l',
              status === s.key && 'bg-emerald-50/60 dark:bg-emerald-950/20'
            )}
          >
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className={cn('text-xl font-extrabold tabular-nums', s.strong ? 'text-violet-700 dark:text-violet-300' : 'text-slate-900 dark:text-white')}>{s.n}</p>
            <p className="text-[11px] text-slate-400 tabular-nums">{s.hint}</p>
          </button>
        ))}
      </div>

      {canManage && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <header className="px-4 pt-4 pb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserRoundX className="w-4 h-4 text-slate-400" /> Ready to settle
              <span className="text-xs font-semibold text-slate-400">{eligible.length}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">People on notice, resigned or terminated who have no settlement yet.</p>
          </header>
          {eligible.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-slate-400">No one is waiting. Employees appear here once a resignation is accepted or their status is set to Notice, Resigned or Terminated.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {eligible.map((p) => (
                <li key={p._id} className="px-4 py-3 grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
                  <div className="flex items-center gap-3 min-w-0">
                    <PersonAvatar name={p.name} src={p.avatar} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{[p.code, p.designation, p.department].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{EXIT_TYPES[p.suggestedExitType]}</p>
                    <p className="text-slate-500 inline-flex items-center gap-1">
                      <CalendarClock className="w-3 h-3" /> {p.lastWorkingDate ? `Last day ${day(p.lastWorkingDate)}` : 'Last day not set'}
                    </p>
                  </div>
                  <ClearanceSummary clearance={p.clearance} />
                  <button type="button" className={btn.primary} onClick={() => setStarting(p)}>
                    <Wallet className="w-3.5 h-3.5" /> Start settlement
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 justify-between">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search settlements"
              placeholder="Search name, code or reference"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/40"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Select label="Status" value={status} onChange={filter(setStatus)}>
              <option value="">All statuses</option>
              {Object.entries(STATUS).map(([v, m]) => (
                <option key={v} value={v}>
                  {m.label}
                </option>
              ))}
            </Select>
            <Select label="Exit type" value={exitType} onChange={filter(setExitType)}>
              <option value="">All exit types</option>
              {Object.entries(EXIT_TYPES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <Select label="Department" value={dept} onChange={filter(setDept)}>
              <option value="">All departments</option>
              {(deptData?.data || []).map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className={cn('overflow-x-auto transition-opacity', isFetching && 'opacity-60')}>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <tr>
                <th scope="col" className="py-2.5 px-4 text-left">Employee</th>
                <th scope="col" className="py-2.5 px-4 text-left">Exit</th>
                <th scope="col" className="py-2.5 px-4 text-left">Clearance</th>
                <th scope="col" className="py-2.5 px-4 text-right">Earnings</th>
                <th scope="col" className="py-2.5 px-4 text-right">Deductions</th>
                <th scope="col" className="py-2.5 px-4 text-right">Net</th>
                <th scope="col" className="py-2.5 px-4 text-left">Status</th>
                <th scope="col" className="py-2.5 px-4"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {!currentData && (
                <tr>
                  <td colSpan={8} className="p-4">
                    <div className="h-24 rounded-lg bg-slate-50 dark:bg-slate-800/50 animate-pulse" />
                  </td>
                </tr>
              )}
              {currentData && docs.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                    {debounced || status || exitType || dept ? 'No settlement matches these filters.' : 'No settlements yet. Start one from the list above.'}
                  </td>
                </tr>
              )}
              {docs.map((s) => {
                const e = s.employeeId || {};
                return (
                  <tr key={s._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[13rem]">
                        <PersonAvatar name={e.name} src={e.avatar} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{e.name}</p>
                          <p className="text-[11px] text-slate-500 truncate tabular-nums">
                            {s.reference} · {[e.employeeCode, e.departmentId?.name].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{EXIT_TYPES[s.exitType]}</p>
                      <p className="text-slate-500">Last day {day(s.lastWorkingDate)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <ClearanceSummary clearance={s.clearance} compact />
                    </td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">{money(s.totalEarnings)}</td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums whitespace-nowrap text-rose-600 dark:text-rose-400">− {money(s.totalDeductions)}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span className={cn('text-sm font-bold tabular-nums', s.netSettlement < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white')}>{money(s.netSettlement)}</span>
                      {s.netSettlement < 0 && <span className="block text-[10px] text-rose-500">owed by employee</span>}
                    </td>
                    <td className="py-3 px-4">
                      <SettlementStatus status={s.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link to={`/payroll/settlement/${s._id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                        Open <ArrowRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-3">
          <Pager page={page} limit={LIMIT} total={meta?.totalDocs || 0} onPage={setPage} />
        </div>
      </section>

      <StartSettlementDialog person={starting} onClose={() => setStarting(null)} />
    </div>
  );
}

export function FinalSettlementPage() {
  const { canScope } = usePermission();
  if (!canScope('payroll.manage', 'all') && !canScope('payroll.approve', 'all')) return <PermissionDeniedState />;
  return <SettlementsView />;
}

export default FinalSettlementPage;
