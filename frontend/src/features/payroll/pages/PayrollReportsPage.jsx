/**
 * @file PayrollReportsPage.jsx
 * @description Payroll reports for HR and finance over any month range: summary with the monthly
 * cost chart, the employee-wise payroll register, departments, statutory deductions (tax, EOBI,
 * PF, social security) and runs & payments. Only released payroll (approved or paid) is reported.
 * The tab, period and department live in the URL, so a report can be shared as a link.
 */

import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Printer, ChevronDown, LayoutDashboard, Table2, Building2, Landmark, CalendarCheck2 } from 'lucide-react';
import { useGetPayrollReportSummaryQuery } from '../payrollApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { PermissionDeniedState } from '../../../components/common/PermissionDeniedState.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { periodPresets, ym, rangeLabel } from '../reports/reportParts.jsx';
import { SummaryTab, DepartmentsTab, RunsTab, RegisterTab, StatutoryTab, Loading } from '../reports/reportTabs.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const TABS = [
  { id: 'summary', label: 'Summary', icon: LayoutDashboard },
  { id: 'register', label: 'Payroll register', icon: Table2 },
  { id: 'departments', label: 'Departments', icon: Building2 },
  { id: 'statutory', label: 'Tax & statutory', icon: Landmark },
  { id: 'runs', label: 'Runs & payments', icon: CalendarCheck2 }
];
const parseYm = (s) => {
  const m = /^(\d{4})-(\d{2})$/.exec(s || '');
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null;
};
const control =
  'h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00C471]/40';

function PayrollReportsView() {
  const [params, setParams] = useSearchParams();
  const presets = useMemo(() => periodPresets(), []);
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'summary';
  const presetId = params.get('range') || 'ytd';
  const preset = presets.find((p) => p.id === presetId);
  const custom = { from: parseYm(params.get('from')), to: parseYm(params.get('to')) };
  const period = preset || (custom.from && custom.to ? custom : presets[0]);
  const departmentId = params.get('dept') || '';

  const set = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next, { replace: true });
  };

  const needsSummary = ['summary', 'departments', 'runs'].includes(tab);
  const { currentData, isFetching, isError, error, refetch } = useGetPayrollReportSummaryQuery(
    { from: ym(period.from), to: ym(period.to), ...(departmentId ? { departmentId } : {}) },
    { skip: !needsSummary }
  );
  const { data: deptData } = useGetDepartmentsQuery({ limit: 200 });
  const departments = deptData?.data || [];
  const deptName = departments.find((d) => d._id === departmentId)?.name;
  const summary = currentData?.data;

  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <BackButton fallback="/payroll/runs" />
      </div>
      <PageHeader
        title="Payroll reports"
        subtitle={`${rangeLabel(period.from, period.to)}${deptName ? `, ${deptName}` : ', all departments'}. Approved and paid payroll only.`}
        showClock={false}
        actions={
          <div className="flex items-center gap-2 flex-wrap print:hidden">
            <div className="relative">
              <Select
                aria-label="Report period"
                value={preset ? presetId : 'custom'}
                onChange={(e) =>
                  e.target.value === 'custom'
                    ? set({ range: 'custom', from: ym(period.from), to: ym(period.to) })
                    : set({ range: e.target.value, from: '', to: '' })
                }
                className={cn(control, 'appearance-none pl-3 pr-8 cursor-pointer')}
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom range…</option>
              </Select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            {!preset && (
              <>
                <input type="month" aria-label="From month" value={ym(period.from)} max={ym(period.to)} onChange={(e) => e.target.value && set({ from: e.target.value })} className={cn(control, 'px-2')} />
                <span className="text-xs text-slate-400">to</span>
                <input type="month" aria-label="To month" value={ym(period.to)} min={ym(period.from)} onChange={(e) => e.target.value && set({ to: e.target.value })} className={cn(control, 'px-2')} />
              </>
            )}
            <div className="relative">
              <Select aria-label="Department" value={departmentId} onChange={(e) => set({ dept: e.target.value })} className={cn(control, 'appearance-none pl-3 pr-8 cursor-pointer max-w-[12rem]')}>
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            {needsSummary && <RefreshButton onRefresh={refetch} isFetching={isFetching} />}
            <button type="button" onClick={() => window.print()} className={cn(control, 'px-3 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer')}>
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        }
      />

      <div role="tablist" aria-label="Report" className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 print:hidden">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => set({ tab: id === 'summary' ? '' : id })}
            className={cn(
              'h-10 px-3 -mb-px inline-flex items-center gap-1.5 border-b-2 text-sm font-semibold whitespace-nowrap cursor-pointer',
              tab === id
                ? 'border-[#00C471] text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            )}
          >
            <Icon className={cn('w-4 h-4', tab === id ? 'text-[#049856]' : 'text-slate-400')} />
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab).label}>
        {tab === 'register' && <RegisterTab period={period} departmentId={departmentId} />}
        {tab === 'statutory' && <StatutoryTab period={period} departmentId={departmentId} />}
        {needsSummary &&
          (isError ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : !summary ? (
            <Loading />
          ) : (
            <div className={cn('transition-opacity', isFetching && 'opacity-60')}>
              {tab === 'summary' && <SummaryTab data={summary} />}
              {tab === 'departments' && <DepartmentsTab data={summary} />}
              {tab === 'runs' && <RunsTab data={summary} />}
            </div>
          ))}
      </div>
    </div>
  );
}

export function PayrollReportsPage() {
  const { canScope } = usePermission();
  if (!canScope('payroll.view', 'all')) return <PermissionDeniedState />;
  return <PayrollReportsView />;
}

export default PayrollReportsPage;
