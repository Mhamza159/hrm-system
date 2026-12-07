/**
 * @file AttritionEmployeesPage.jsx
 * @description /attrition/employees — every scored employee with filters kept in the URL
 * (?search=&departmentId=&riskLevel=&rising=true&sortBy=&sortOrder=&page=), so links like
 * /attrition/employees?riskLevel=High open pre-filtered.
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, TrendingUp, ChevronLeft, ChevronRight, UserSearch } from 'lucide-react';
import { useGetAttritionScoresQuery, useGetDepartmentRiskAnalyticsQuery } from '../attritionApi.js';
import {
  AttritionHeader, AttritionTabs, ChangeDelta, RiskBadge, ScoreBar, Sparkline, RISK, RISK_LEVELS, ACTION_STATUS
} from '../components/attritionParts.jsx';
import { Avatar, btn, cardCls, inputCls, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { timeAgo } from '../../projects/components/reportKit.jsx';
import { EmptyState, ErrorState, Pulse } from '../components/employeeStates.jsx';
import { Select } from '../../../components/common/Select.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const LIMIT = 15;
const SORTS = [
  { value: 'riskScore:desc', label: 'Highest risk' },
  { value: 'change:desc', label: 'Biggest rise' },
  { value: 'employeeName:asc', label: 'Name A–Z' },
  { value: 'calculatedAt:desc', label: 'Recently calculated' }
];
const FILTER_KEYS = ['search', 'departmentId', 'riskLevel', 'rising'];
const segCls = (on) =>
  cn(
    'inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50',
    on ? 'bg-white text-slate-900 shadow-sm dark:bg-[#111D17] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
  );

function lastFactor(row) {
  const top = row.topFactors?.[0];
  if (!top) return '—';
  return top.replace(/\s*\(\+[\d.]+\)$/, '');
}

function RowSkeleton() {
  return Array.from({ length: 6 }, (_, i) => (
    <tr key={i}>
      <td colSpan={7} className="px-4 py-3">
        <Pulse className="h-9" />
      </td>
    </tr>
  ));
}

export function AttritionEmployeesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const get = (k, d = '') => params.get(k) || d;
  const sortBy = get('sortBy', 'riskScore');
  const sortOrder = get('sortOrder', 'desc');
  const page = Math.max(1, Number(get('page', '1')) || 1);
  const [searchText, setSearchText] = useState(get('search'));

  const update = (patch, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  // Debounce typing into the URL
  useEffect(() => {
    if (searchText.trim() === get('search')) return undefined;
    const id = setTimeout(() => update({ search: searchText.trim() }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const query = { page, limit: LIMIT, sortBy, sortOrder };
  FILTER_KEYS.forEach((k) => get(k) && (query[k] = get(k)));
  const { data, isLoading, isFetching, isError, error, refetch } = useGetAttritionScoresQuery(query);
  const { data: departments = [] } = useGetDepartmentRiskAnalyticsQuery();
  const rows = data?.data || [];
  const meta = data?.meta || { page, pages: 1, total: rows.length };
  const hasFilters = FILTER_KEYS.some((k) => get(k));

  const clearFilters = () => {
    setSearchText('');
    update(Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])));
  };

  return (
    <div className="space-y-6">
      <AttritionHeader title="Employees at risk" subtitle="Everyone with a risk score, the signal driving it and what has been done." />
      <AttritionTabs />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search name, code or email"
            aria-label="Search employees"
            className={cn(inputCls, 'h-9 pl-9')}
          />
        </div>
        <Select aria-label="Department" value={get('departmentId')} onChange={(e) => update({ departmentId: e.target.value })} className={cn(inputCls, 'h-9 w-auto min-w-[150px]')}>
          <option value="">All departments</option>
          {departments.filter((d) => d.departmentId).map((d) => (
            <option key={d.departmentId} value={d.departmentId}>{d.departmentName}</option>
          ))}
        </Select>
        <div role="group" aria-label="Risk level" className="inline-flex gap-0.5 overflow-x-auto rounded-lg bg-slate-100 p-0.5 dark:bg-[#0A110D]">
          <button type="button" aria-pressed={!get('riskLevel')} onClick={() => update({ riskLevel: '' })} className={segCls(!get('riskLevel'))}>All</button>
          {RISK_LEVELS.map((l) => {
            const Icon = RISK[l].icon;
            const on = get('riskLevel') === l;
            return (
              <button key={l} type="button" aria-pressed={on} onClick={() => update({ riskLevel: on ? '' : l })} className={segCls(on)}>
                <Icon className="h-3 w-3" aria-hidden="true" />
                {l}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-pressed={get('rising') === 'true'}
          onClick={() => update({ rising: get('rising') === 'true' ? '' : 'true' })}
          className={cn(btn.quiet, get('rising') === 'true' && 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300')}
        >
          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> Rising only
        </button>
        <Select
          aria-label="Sort by"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [b, o] = e.target.value.split(':');
            update({ sortBy: b, sortOrder: o });
          }}
          className={cn(inputCls, 'h-9 w-auto sm:ml-auto')}
        >
          {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>

      {isError ? (
        <ErrorState message={error?.data?.message} onRetry={refetch} />
      ) : !isLoading && !rows.length ? (
        hasFilters ? (
          <EmptyState icon={UserSearch} title="No one matches these filters" action={<button type="button" onClick={clearFilters} className={btn.quiet}>Clear filters</button>}>
            Try another level or department, or turn off "Rising only".
          </EmptyState>
        ) : (
          <EmptyState icon={UserSearch} title="No risk scores yet" action={<Link to="/attrition" className={btn.quiet}>Go to overview</Link>}>
            Scores appear here after the first calculation runs.
          </EmptyState>
        )
      ) : (
        <div className={cn(cardCls, 'overflow-hidden', isFetching && !isLoading && 'opacity-70 transition-opacity')}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-xs text-slate-500 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Employee</th>
                  <th scope="col" className="w-40 px-4 py-2.5 font-semibold">Score</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Level</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Change</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">12 weeks</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Top factor</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Last action</th>
                </tr>
              </thead>
              {isLoading ? (
                <tbody><RowSkeleton /></tbody>
              ) : (
                <StaggerList as="tbody" key={`${page}-${params.toString()}`} className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {rows.map((r) => {
                    const emp = typeof r.employeeId === 'object' ? r.employeeId : {};
                    const to = `/attrition/employees/${r._id}`;
                    const status = r.lastAction && ACTION_STATUS[r.lastAction.status];
                    return (
                      <StaggerItem as="tr" key={r._id} onClick={() => navigate(to)} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#13221B]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={emp.name} src={emp.avatar} size="sm" />
                            <div className="min-w-0">
                              <Link to={to} onClick={(e) => e.stopPropagation()} className="block truncate font-medium text-slate-900 hover:text-[#049856] focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:text-white dark:hover:text-[#00C471]">
                                {emp.name || 'Employee'}
                              </Link>
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {[emp.employeeCode, emp.designation, r.departmentId?.name].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3"><ScoreBar score={r.riskScore} level={r.riskLevel} /></td>
                        <td className="px-4 py-3"><RiskBadge level={r.riskLevel} /></td>
                        <td className="px-4 py-3"><ChangeDelta change={r.previousScore == null ? null : r.change} /></td>
                        <td className="px-4 py-3"><Sparkline points={(r.history || []).map((h) => h.riskScore)} level={r.riskLevel} /></td>
                        <td className="max-w-[220px] px-4 py-3">
                          <p className="truncate text-xs text-slate-600 dark:text-slate-300" title={lastFactor(r)}>{lastFactor(r)}</p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-500">{timeAgo(r.calculatedAt)}</p>
                        </td>
                        <td className="px-4 py-3">
                          {r.lastAction ? (
                            <div className="min-w-0">
                              <p className="truncate text-xs text-slate-700 dark:text-slate-200">{r.lastAction.type}</p>
                              {status && <span className={cn('mt-0.5 inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset', status.chip)}>{status.label}</span>}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">None yet</span>
                          )}
                        </td>
                      </StaggerItem>
                    );
                  })}
                </StaggerList>
              )}
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
            <span>{meta.total ?? 0} {meta.total === 1 ? 'person' : 'people'}</span>
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, true)} className={btn.quiet}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="tabular-nums">Page {meta.page || page} of {meta.pages || 1}</span>
              <button type="button" aria-label="Next page" disabled={page >= (meta.pages || 1)} onClick={() => update({ page: String(page + 1) }, true)} className={btn.quiet}>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
