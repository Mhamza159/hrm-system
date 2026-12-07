/**
 * @file OnboardingPage.jsx
 * @description New-hire onboarding checklists. HR sees everyone, department managers see their
 * team (the backend scopes the list). Tiles, tabs and search are all derived from that list.
 */

import React, { useMemo, useState } from 'react';
import { UserCheck, Search, CheckCircle2, AlarmClock, Gauge, Hourglass, LayoutGrid, Table2, Mail, CalendarDays, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useGetOnboardingsQuery, useResendWelcomeEmailMutation } from '../onboardingApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { OnboardingDetailModal } from '../components/OnboardingDetailModal.jsx';
import { ProgressRing } from '../components/onboardingParts.jsx';
import { ChecklistStatusChip, PersonCell, empInfo, fmtDate, dueInfo } from '../components/lifecycleKit.jsx';
import { KpiTile, KpiGrid, Explainer, Meter, fmtPct } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn, Chip } from '../../projects/components/projectParts.jsx';
import { ViewToggle } from '../../projects/components/timesheetParts.jsx';
import { cardCls, inputCls, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { Select } from '../../../components/common/Select.jsx';

const TABS = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled']
];
const OPEN = ['pending', 'in_progress'];
// "In progress" also covers checklists not started yet: both are still open
const inTab = (c, tab) => tab === 'all' || (tab === 'in_progress' ? OPEN.includes(c.status) : c.status === tab);

export const OnboardingPage = () => {
  const [tab, setTab] = useState('all');
  const [dept, setDept] = useState('');
  const [search, setSearch] = useState('');
  const [asTable, setAsTable] = useState(false);
  const [selected, setSelected] = useState(null);

  const { data: res, isLoading, isFetching, error, refetch } = useGetOnboardingsQuery({ departmentId: dept || undefined });
  const rows = useMemo(() => res?.data || [], [res]);
  const { data: deptRes } = useGetDepartmentsQuery();
  const departments = deptRes?.data || [];
  const [resendWelcome, { isLoading: resending }] = useResendWelcomeEmailMutation();

  const kpi = useMemo(() => {
    const open = rows.filter((c) => OPEN.includes(c.status));
    const counted = rows.filter((c) => c.status !== 'cancelled');
    return {
      open: open.length,
      completed: rows.filter((c) => c.status === 'completed').length,
      overdue: open.reduce((s, c) => s + (c.overdueTasks || 0), 0),
      overdueHires: open.filter((c) => c.overdueTasks > 0).length,
      avg: counted.length ? counted.reduce((s, c) => s + (c.progressPercent || 0), 0) / counted.length : null,
      counted: counted.length
    };
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((c) => {
      if (!inTab(c, tab)) return false;
      if (!q) return true;
      const p = empInfo(c.employeeId);
      return p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
    });
  }, [rows, tab, search]);

  const handleResend = async (chk) => {
    try {
      const r = await resendWelcome(chk._id).unwrap();
      toast.success(r?.message || `Welcome email sent to ${empInfo(chk.employeeId).name}`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not send the welcome email');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <UserCheck className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Onboarding
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Follow each new hire's checklist, chase overdue tasks and see who is ready for day one.</p>
        </div>
        <RefreshButton onRefresh={refetch} isFetching={isFetching} />
      </header>

      {isLoading && !res ? (
        <ScreenSkeleton variant="cards" />
      ) : error && !res ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} title="Could not load onboardings" />
      ) : (
        <>
          <KpiGrid>
            <KpiTile icon={Hourglass} tone="blue" label="In progress" value={kpi.open} hint="Open checklists, including ones not started yet." />
            <KpiTile icon={CheckCircle2} label="Completed" value={kpi.completed} hint="New hires with every onboarding task done." />
            <KpiTile
              icon={AlarmClock}
              tone={kpi.overdue ? 'rose' : 'slate'}
              label="Overdue tasks"
              value={kpi.overdue}
              status={kpi.overdue ? 'critical' : 'good'}
              statusText={kpi.overdue ? `Across ${kpi.overdueHires} new hire${kpi.overdueHires === 1 ? '' : 's'}` : 'Nothing overdue'}
              hint="Open tasks past their due date on open checklists."
            />
            <KpiTile
              icon={Gauge}
              tone="violet"
              label="Average progress"
              value={kpi.avg == null ? '—' : fmtPct(kpi.avg)}
              hint={kpi.counted ? `Share of tasks done, averaged over ${kpi.counted} checklist${kpi.counted === 1 ? '' : 's'} (cancelled left out).` : 'Shows once a checklist exists.'}
            />
          </KpiGrid>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className={tabBarCls} role="tablist" aria-label="Filter by status">
              {TABS.map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className={tabCls(tab === k)} onClick={() => setTab(k)}>
                  {l} <span className="tabular-nums opacity-80">{rows.filter((c) => inTab(c, k)).length}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative sm:w-64">
                <span className="sr-only">Search by name or employee code</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or code" className={`${inputCls} pl-9`} />
              </label>
              <label className="sm:w-52">
                <span className="sr-only">Department</span>
                <Select value={dept} onChange={(e) => setDept(e.target.value)} className={inputCls}>
                  <option value="">All departments</option>
                  {departments.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </label>
              <ViewToggle asTable={asTable} onChange={setAsTable} icons={[LayoutGrid, Table2]} />
            </div>
          </div>

          {visible.length === 0 ? (
            rows.length === 0 ? (
              <EmptyState
                icon={UserCheck}
                title="No onboardings yet"
                description="A checklist opens automatically when a candidate is hired or a new employee is added. It will show up here."
              />
            ) : (
              <EmptyState icon={Search} title="Nothing matches these filters" description="Try another status tab, department or search term." compact />
            )
          ) : asTable ? (
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                  <tr>
                    {['New hire', 'Joining date', 'Progress', 'Tasks', 'Next due', 'Status', 'Template'].map((h) => (
                      <th key={h} scope="col" className="px-4 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {visible.map((c) => {
                    const next = dueInfo(c.nextDueDate);
                    return (
                      <tr
                        key={c._id}
                        tabIndex={0}
                        onClick={() => setSelected(c)}
                        onKeyDown={(e) => e.key === 'Enter' && setSelected(c)}
                        className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-[#13221B] dark:focus-visible:bg-[#13221B]"
                      >
                        <td className="px-4 py-3"><PersonCell employee={c.employeeId} size="sm" /></td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{fmtDate(c.employeeId?.joiningDate || c.startDate)}</td>
                        <td className="px-4 py-3">
                          <div className="flex w-36 items-center gap-2">
                            <Meter value={c.progressPercent || 0} label="Progress" />
                            <span className="w-9 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300">{fmtPct(c.progressPercent)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">
                          {c.completedTasks ?? 0} / {c.totalTasks ?? 0}
                          {c.overdueTasks > 0 && <Chip meta={{ label: `${c.overdueTasks} overdue`, tone: 'rose' }} className="ml-2" />}
                        </td>
                        <td className="px-4 py-3">{c.nextDueDate ? <Chip meta={next} /> : <span className="text-slate-400">—</span>}</td>
                        <td className="px-4 py-3"><ChecklistStatusChip status={c.status} /></td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.templateId?.name || 'Built-in defaults'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <StaggerList className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((c) => (
                <StaggerItem key={c._id} className={`${cardCls} flex flex-col transition-shadow hover:shadow-md`}>
                  <button
                    type="button"
                    onClick={() => setSelected(c)}
                    className="flex flex-1 flex-col gap-4 rounded-t-xl p-5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00C471]/50"
                  >
                    <div className="flex w-full items-start justify-between gap-3">
                      <PersonCell employee={c.employeeId} />
                      <ProgressRing value={c.progressPercent} />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ChecklistStatusChip status={c.status} />
                      {c.overdueTasks > 0 && OPEN.includes(c.status) && <Chip meta={{ label: `${c.overdueTasks} overdue`, tone: 'rose' }} />}
                      {c.nextDueDate && OPEN.includes(c.status) && <Chip meta={{ ...dueInfo(c.nextDueDate), label: `Next: ${dueInfo(c.nextDueDate).label.toLowerCase()}` }} />}
                    </div>
                    <div className="w-full space-y-1.5">
                      <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>Tasks done</span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                          {c.completedTasks ?? 0} of {c.totalTasks ?? 0}
                        </span>
                      </div>
                      <Meter value={c.progressPercent || 0} label={`${empInfo(c.employeeId).name} onboarding progress`} />
                    </div>
                    <dl className="grid w-full grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Joining</dt>
                        <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{fmtDate(c.employeeId?.joiningDate || c.startDate)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-slate-500 dark:text-slate-400"><FileText className="h-3.5 w-3.5" aria-hidden="true" /> Template</dt>
                        <dd className="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200">{c.templateId?.name || 'Built-in defaults'}</dd>
                      </div>
                    </dl>
                  </button>
                  <Can perform="onboard.manage">
                    <div className="flex justify-end border-t border-slate-100 px-5 py-3 dark:border-[#1A3125]">
                      <button type="button" className={tintBtn.violet} disabled={resending || c.status === 'cancelled'} onClick={() => handleResend(c)}>
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Resend welcome email
                      </button>
                    </div>
                  </Can>
                </StaggerItem>
              ))}
            </StaggerList>
          )}

          <Explainer title="How onboarding works">
            <p>When someone is hired, an onboarding checklist opens from the newest active template for their department, or the company-wide one, or the built-in defaults.</p>
            <p>Each task has a due date counted from the joining date and goes to the new hire, their manager, HR or IT.</p>
            <p>Progress is the share of tasks done. A task is overdue once its due date has passed and it is still open.</p>
            <p>The checklist completes itself when the last task is done. HR can add tasks, remind owners or cancel a checklist from its detail view.</p>
            <p>You only see the new hires you are allowed to: HR sees everyone, managers see their team.</p>
          </Explainer>
        </>
      )}

      <OnboardingDetailModal isOpen={!!selected} onClose={() => setSelected(null)} checklistId={selected?._id} initialChecklist={selected} />
    </div>
  );
};
