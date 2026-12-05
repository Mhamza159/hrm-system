/**
 * @file ResignationPage.jsx
 * @description Resignations. Everyone sees their own resignation (submit, follow, withdraw, exit
 * interview, letters). HR and managers also get the review queue for the people in their scope.
 */

import React, { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { CalendarClock, CheckCircle2, FileSignature, Hourglass, Search, Undo2 } from 'lucide-react';
import { useGetMyResignationQuery, useGetResignationsQuery } from '../onboardingApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { cardCls, inputCls, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { KpiTile, KpiGrid, ChartCard, Section, Explainer, Donut, ChartEmpty, Meter, foldOther, timeAgo } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { RESIGNATION_STATUS, RESIGNATION_REASONS, ResignationStatusChip, ChecklistStatusChip, PersonCell, empInfo, fmtDate, daysUntil } from '../components/lifecycleKit.jsx';
import { MyResignationPanel } from '../components/resignationParts.jsx';
import { ResignationDetailModal } from '../components/ResignationDetailModal.jsx';

const TABS = ['all', 'submitted', 'accepted', 'rejected', 'withdrawn'];

/* ------------------------------------------------------------------ queue */

function ResignationQueue() {
  const { data, error, isLoading, isFetching, refetch } = useGetResignationsQuery({});
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const rows = useMemo(() => data?.data || [], [data]);

  const stats = useMemo(() => {
    const by = (s) => rows.filter((r) => r.status === s).length;
    const upcoming = rows.filter((r) => {
      const n = r.status === 'accepted' ? daysUntil(r.officialLastWorkingDay) : null;
      return n != null && n >= 0 && n <= 30;
    }).length;
    const reasons = {};
    for (const r of rows) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    const reasonRows = foldOther(
      Object.entries(reasons).map(([k, v]) => ({ name: RESIGNATION_REASONS[k] || k, value: v })),
      'value'
    );
    return { submitted: by('submitted'), accepted: by('accepted'), rejected: by('rejected'), withdrawn: by('withdrawn'), upcoming, reasonRows };
  }, [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab !== 'all' && r.status !== tab) return false;
      if (!q) return true;
      const p = empInfo(r.employeeId);
      return [p.name, p.code, p.department, p.designation].some((v) => v.toLowerCase().includes(q));
    });
  }, [rows, tab, search]);

  const selected = rows.find((r) => r._id === selectedId) || null;

  if (isLoading) return <ScreenSkeleton variant="cards" />;
  if (error) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;

  return (
    <Section title="Resignation queue" subtitle="Resignations from the people you manage or support. Open one to decide, read the exit interview or follow clearance." actions={<RefreshButton onRefresh={refetch} isFetching={isFetching} />}>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <KpiGrid cols="grid-cols-1 sm:grid-cols-2">
          <KpiTile icon={Hourglass} tone="amber" label="Under review" value={stats.submitted} hint="Submitted and waiting for a decision." />
          <KpiTile icon={CheckCircle2} label="Accepted" value={stats.accepted} hint="Accepted resignations, in notice or already left." />
          <KpiTile icon={CalendarClock} tone="blue" label="Leaving in 30 days" value={stats.upcoming} hint="Accepted, with an official last day in the next 30 days." />
          <KpiTile icon={Undo2} tone="slate" label="Withdrawn or not accepted" value={stats.withdrawn + stats.rejected} hint={`${stats.withdrawn} withdrawn by the employee, ${stats.rejected} not accepted.`} />
        </KpiGrid>
        <ChartCard title="Why people leave" subtitle="Main reason given, all resignations in your scope.">
          {stats.reasonRows.length ? <Donut data={stats.reasonRows} height={160} centerLabel="resignations" /> : <ChartEmpty>No resignations yet, so no reasons to show.</ChartEmpty>}
        </ChartCard>
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-[#1A3125] lg:flex-row lg:items-center lg:justify-between">
          <div className={tabBarCls} role="tablist" aria-label="Filter by status">
            {TABS.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tabCls(tab === k)} onClick={() => setTab(k)}>
                {k === 'all' ? 'All' : RESIGNATION_STATUS[k].label}
                <span className="tabular-nums opacity-75">{k === 'all' ? rows.length : stats[k]}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-72">
            <label htmlFor="rq-search" className="sr-only">
              Search employees
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="rq-search" className={`${inputCls} pl-9`} placeholder="Search name, code or department" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  {['Employee', 'Reason', 'Submitted', 'Intended last day', 'Official last day', 'Status', 'Clearance', 'Exit interview'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <StaggerList as="tbody" className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {shown.map((r) => {
                  const n = r.status === 'accepted' ? daysUntil(r.officialLastWorkingDay) : null;
                  return (
                    <StaggerItem as="tr" key={r._id} onClick={() => setSelectedId(r._id)} className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B]">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setSelectedId(r._id)} className="rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 cursor-pointer" aria-label={`Open resignation of ${empInfo(r.employeeId).name}`}>
                          <PersonCell employee={r.employeeId} size="sm" />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{RESIGNATION_REASONS[r.reason] || r.reason}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300" title={fmtDate(r.submissionDate)}>
                        {timeAgo(r.submissionDate)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">{fmtDate(r.intendedLastWorkingDay)}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">
                        {r.officialLastWorkingDay ? fmtDate(r.officialLastWorkingDay) : '—'}
                        {n != null && n >= 0 && n <= 30 && <span className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300">{n === 0 ? 'Today' : `in ${n} days`}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <ResignationStatusChip status={r.status} />
                      </td>
                      <td className="px-4 py-3">
                        {r.clearance ? (
                          <div className="w-32 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <ChecklistStatusChip status={r.clearance.status} />
                              <span className="tabular-nums text-slate-500 dark:text-slate-400">{r.clearance.progressPercent || 0}%</span>
                            </div>
                            <Meter value={r.clearance.progressPercent || 0} status={r.clearance.status === 'completed' ? 'good' : 'warning'} label="Clearance progress" />
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {r.status !== 'accepted' ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <Chip meta={r.exitInterviewSubmitted ? { label: 'Submitted', tone: 'violet' } : { label: 'Pending', tone: 'slate' }} />
                        )}
                      </td>
                    </StaggerItem>
                  );
                })}
              </StaggerList>
            </table>
          </div>
        ) : (
          <EmptyState
            compact
            icon={FileSignature}
            title={rows.length ? 'No resignations match' : 'No resignations yet'}
            description={rows.length ? 'Try another status or clear the search.' : 'When someone in your scope resigns, it shows up here for review.'}
          />
        )}
      </div>

      <Explainer title="How this works">
        <p>
          An employee submits a resignation with an intended last working day and a reason. It shows here as under review for their manager and HR. Accepting it sets the official last
          working day, the notice period and an optional handover person; the employee moves to notice and their exit clearance opens with tasks timed from the last day. Not accepting
          needs a reason that the employee sees. The employee can withdraw only while it is under review. Leaving in 30 days counts accepted resignations whose official last day falls
          in the next 30 days, and the reasons chart counts every resignation in your scope.
        </p>
      </Explainer>

      <ResignationDetailModal isOpen={!!selected} resignation={selected} onClose={() => setSelectedId(null)} onDecided={refetch} />
    </Section>
  );
}

/* ------------------------------------------------------------------- page */

export const ResignationPage = () => {
  const user = useSelector((s) => s.auth.user);
  const { canScope } = usePermission();
  const employeeId = String(user?.employeeId?._id || user?.employeeId || '');
  const showQueue = canScope('offboard.view', 'team');
  const my = useGetMyResignationQuery(undefined, { skip: !employeeId });
  const mine = my.data?.data || null;
  const name = user?.employeeId?.name || user?.name || 'employee';

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <FileSignature className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Resignations
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {showQueue ? 'Your own resignation, and the review queue for your team.' : 'Submit and follow your resignation, exit interview and clearance.'}
          </p>
        </div>
        {employeeId && <RefreshButton onRefresh={my.refetch} isFetching={my.isFetching} />}
      </header>

      {employeeId ? (
        my.isLoading ? (
          <div className={`${cardCls} h-40 animate-pulse`} />
        ) : my.error ? (
          <ErrorState error={my.error} onRetry={my.refetch} isRetrying={my.isFetching} />
        ) : (
          <MyResignationPanel resignation={mine} employeeId={employeeId} name={name} />
        )
      ) : (
        !showQueue && <EmptyState icon={FileSignature} title="No employee record" description="Your account is not linked to an employee record, so there is no resignation to show." />
      )}

      {showQueue && <ResignationQueue />}
    </div>
  );
};

export default ResignationPage;
