/**
 * @file OffboardingPage.jsx
 * @description Exit clearance list: every departing employee's sign-offs, outstanding assets and
 * last working day. HR sees everyone; department managers see their departments and reports.
 * `?open=<checklistId>` opens that clearance's detail.
 */

import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { AlarmClock, CalendarClock, CheckCircle2, ClipboardCheck, Laptop, Search, ShieldAlert, UserX } from 'lucide-react';
import { useGetOffboardingsQuery, useTriggerDeactivationMutation } from '../onboardingApi.js';
import { ExitClearanceDetailModal } from '../components/ExitClearanceDetailModal.jsx';
import { ChecklistStatusChip, PersonCell, daysUntil, empInfo, fmtDate } from '../components/lifecycleKit.jsx';
import { ClearanceStrip, DaysLeftChip, ExitTypeChip, lwdOf, useIsHR } from '../components/clearanceParts.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { Explainer, KpiGrid, KpiTile, Meter } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { springs, staggerItem, staggerList } from '../../../lib/motion.js';
import { Select } from '../../../components/common/Select.jsx';

const OPEN = ['pending', 'in_progress'];
const TABS = [
  { key: 'open', label: 'Open', match: (r) => OPEN.includes(r.status) },
  { key: 'completed', label: 'Cleared', match: (r) => r.status === 'completed' },
  { key: 'cancelled', label: 'Cancelled', match: (r) => r.status === 'cancelled' },
  { key: 'all', label: 'All', match: () => true }
];

export const OffboardingPage = () => {
  const reduce = useReducedMotion();
  const isHR = useIsHR();
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const [tab, setTab] = useState('open');
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [askDeactivate, setAskDeactivate] = useState(false);

  const { data: res, isLoading, isFetching, error, refetch } = useGetOffboardingsQuery();
  const [triggerDeactivation, { isLoading: deactivating }] = useTriggerDeactivationMutation();
  const rows = useMemo(() => res?.data || [], [res]);

  const kpi = useMemo(() => {
    const open = rows.filter((r) => OPEN.includes(r.status));
    return {
      open: open.length,
      cleared: rows.filter((r) => r.status === 'completed').length,
      assets: open.reduce((s, r) => s + (r.assetsOutstanding || 0), 0),
      assetPeople: open.filter((r) => r.assetsOutstanding > 0).length,
      overdue: open.reduce((s, r) => s + (r.overdueTasks || 0), 0),
      soon: open.filter((r) => {
        const n = daysUntil(lwdOf(r));
        return n != null && n >= 0 && n <= 7;
      }).length
    };
  }, [rows]);

  const departments = useMemo(() => [...new Set(rows.map((r) => empInfo(r.employeeId).department).filter(Boolean))].sort(), [rows]);

  const tabMatch = TABS.find((t) => t.key === tab).match;
  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (!tabMatch(r)) return false;
    const p = empInfo(r.employeeId);
    if (dept && p.department !== dept) return false;
    return !q || [p.name, p.code, p.department, p.designation].some((v) => v.toLowerCase().includes(q));
  });

  const setOpen = (id) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('open', id);
        else next.delete('open');
        return next;
      },
      { replace: true }
    );

  const runDeactivation = async () => {
    try {
      const r = await triggerDeactivation().unwrap();
      toast.success(r?.message || `${r?.data?.deactivatedCount ?? 0} account(s) deactivated`);
      setAskDeactivate(false);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not run the deactivation check');
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="cards" />;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <ShieldAlert className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Exit clearance
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Department sign-offs, asset returns and service letters for everyone who is leaving.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {isHR && (
            <button type="button" className={tintBtn.rose} onClick={() => setAskDeactivate(true)}>
              <UserX className="h-3.5 w-3.5" /> Run deactivation check
            </button>
          )}
        </div>
      </header>

      {error && !res ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />
      ) : (
        <>
          <KpiGrid cols="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <KpiTile icon={ClipboardCheck} tone="blue" label="Open clearances" value={kpi.open} hint="Not started or in progress; the employee is still being cleared." />
            <KpiTile icon={CheckCircle2} label="Fully cleared" value={kpi.cleared} hint="Every category signed off; letters can be downloaded." />
            <KpiTile
              icon={Laptop}
              tone={kpi.assets ? 'rose' : 'slate'}
              label="Assets outstanding"
              value={kpi.assets}
              status={kpi.assets ? 'critical' : 'good'}
              statusText={kpi.assets ? `${kpi.assetPeople} ${kpi.assetPeople === 1 ? 'person' : 'people'} still holding assets` : 'All returned'}
              hint="Company assets still assigned to people in open clearances."
            />
            <KpiTile
              icon={AlarmClock}
              tone={kpi.overdue ? 'amber' : 'slate'}
              label="Overdue tasks"
              value={kpi.overdue}
              hint="Open clearance tasks past their due date."
            />
            <KpiTile icon={CalendarClock} tone="violet" label="Leaving within 7 days" value={kpi.soon} hint="Open clearances whose last working day is this week." />
          </KpiGrid>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className={tabBarCls} role="tablist" aria-label="Clearance status">
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tabCls(tab === t.key)} onClick={() => setTab(t.key)}>
                  {t.label}
                  <span className="tabular-nums opacity-80">{rows.filter(t.match).length}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative block sm:w-64">
                <span className="sr-only">Search departing employees</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input type="search" className={`${inputCls} h-9 pl-9`} placeholder="Search by name or code" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                Department
                <Select className={`${inputCls} h-9 w-44`} value={dept} onChange={(e) => setDept(e.target.value)}>
                  <option value="">All departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className={`${cardCls} border-dashed px-6 py-14 text-center`}>
              <CheckCircle2 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{rows.length ? 'No clearances match these filters' : 'No exit clearances yet'}</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                {rows.length ? 'Try another status, department or search.' : 'A clearance opens when a resignation is accepted or an employee is terminated.'}
              </p>
            </div>
          ) : (
            <motion.ul variants={staggerList} initial="hidden" animate="show" className="grid gap-4 lg:grid-cols-2">
              {shown.map((r) => {
                const lwd = lwdOf(r);
                const open = OPEN.includes(r.status);
                const done = r.completedTasks ?? (r.tasks || []).filter((t) => t.completed).length;
                const total = r.totalTasks ?? (r.tasks || []).length;
                return (
                  <motion.li
                    key={r._id}
                    variants={staggerItem(reduce)}
                    whileHover={reduce ? undefined : { y: -2 }}
                    transition={springs.snappy}
                    className={`${cardCls} flex flex-col gap-4 p-5 transition-shadow hover:shadow-md`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <PersonCell employee={r.employeeId} />
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <ChecklistStatusChip status={r.status} />
                        <ExitTypeChip type={r.exitType} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Last working day <span className="font-semibold text-slate-800 dark:text-slate-100">{fmtDate(lwd)}</span>
                      </span>
                      <DaysLeftChip date={lwd} open={open} />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{done}</span> of {total} tasks done
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{r.progressPercent || 0}%</span>
                      </div>
                      <Meter value={r.progressPercent || 0} status={r.status === 'completed' ? 'good' : r.overdueTasks ? 'warning' : 'good'} label="Clearance progress" />
                    </div>

                    <ClearanceStrip tasks={r.tasks} />

                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-[#1A3125]">
                      {open && r.assetsOutstanding > 0 && (
                        <Chip meta={{ tone: 'rose' }} className="gap-1">
                          <Laptop className="h-3 w-3" aria-hidden="true" /> {r.assetsOutstanding} asset{r.assetsOutstanding === 1 ? '' : 's'} not returned
                        </Chip>
                      )}
                      {open && r.overdueTasks > 0 && <Chip meta={{ tone: 'amber', label: `${r.overdueTasks} overdue` }} />}
                      <button type="button" className={`${btn.primary} ms-auto`} onClick={() => setOpen(r._id)}>
                        Open clearance
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </motion.ul>
          )}

          <Explainer title="How exit clearance works">
            <p>
              A clearance opens when a resignation is accepted or an employee is terminated. Its tasks are grouped into IT, department, finance, admin and HR,
              and each group is signed off by the people responsible for it.
            </p>
            <p>Department managers sign off the department handover; HR signs off the rest.</p>
            <p>IT cannot sign off, and the clearance cannot finish, while company assets are still assigned to the employee. Return them in Assets first.</p>
            <p>Experience and relieving letters unlock once every category is signed off.</p>
            <p>The money (salary for days worked, leave encashment, loan recovery) is calculated on the payroll final settlement page, not here.</p>
          </Explainer>
        </>
      )}

      <ExitClearanceDetailModal key={openId || "none"} isOpen={Boolean(openId)} onClose={() => setOpen(null)} offboarding={rows.find((r) => r._id === openId) || (openId ? { _id: openId } : null)} onSignoffSuccess={refetch} />

      <ConfirmDialog
        isOpen={askDeactivate}
        title="Run the deactivation check now?"
        message="Accounts of employees whose official last working day has passed will be deactivated and they will no longer be able to sign in. This also runs every night."
        confirmText="Run check"
        confirmVariant="warning"
        icon={UserX}
        isLoading={deactivating}
        onConfirm={runDeactivation}
        onCancel={() => setAskDeactivate(false)}
      />
    </div>
  );
};
