/**
 * @file ReviewCyclesPage.jsx
 * @description Appraisal cycles: headline numbers, status tabs and a card per cycle with its timeline,
 * stage funnel and the lifecycle actions allowed in its status (Draft → Active → Closed, Closed → Active).
 *
 * SPECIFICATION:
 * - Module: M19 Performance & Appraisal (BUILD-GUIDE Section 22 · Rows 19.2 & 19.9)
 */

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import {
  AlarmClock, BarChart3, Bell, CalendarRange, CheckCircle2, FilePen, Hourglass, Lock, Pencil, PlayCircle, Plus, RotateCcw, Search, Star, Trash2
} from 'lucide-react';
import {
  useGetReviewCyclesQuery,
  useUpdateCycleStatusMutation,
  useLaunchReviewCycleMutation,
  useDeleteReviewCycleMutation,
  useRemindCycleMutation
} from '../performanceApi.js';
import { ReviewCycleModal } from '../components/ReviewCycleModal.jsx';
import { ReviewCycleDetailModal } from '../components/ReviewCycleDetailModal.jsx';
import { CycleStatusChip, CycleTimeline, DepartmentChips, StageFunnel, fmtDate, fmtRating, isPast, periodLabel } from '../components/cycleKit.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { Explainer, KpiGrid, KpiTile } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { springs, staggerItem, staggerList } from '../../../lib/motion.js';
import { Select } from '../../../components/common/Select.jsx';

const STATUS_TABS = ['all', 'Draft', 'Active', 'Closed'];
const THIS_YEAR = new Date().getFullYear();

const isOverdue = (c) => c.status === 'Active' && isPast(c.selfReviewDeadline) && (c.stats?.selfPending || 0) > 0;

/** Confirm copy per lifecycle action */
const CONFIRM = {
  launch: (c) => ({
    title: 'Launch this cycle?',
    message: `Launching "${c.title}" creates a review for every eligible employee (active, probation or notice)${c.departmentIds?.length ? ' in its departments' : ' in every department'} and notifies them to start their self-review. A launched cycle cannot go back to draft.`,
    confirmText: 'Launch cycle',
    confirmVariant: 'primary'
  }),
  close: (c) => ({
    title: 'Close this cycle?',
    message: `Closing "${c.title}" locks every submission: no more goals, self-reviews, manager reviews, peer feedback or finalizing until it is reopened.`,
    confirmText: 'Close cycle',
    confirmVariant: 'warning'
  }),
  reopen: (c) => ({
    title: 'Reopen this cycle?',
    message: `Reopening "${c.title}" makes it active again, so people can submit and managers can finalize. Check the deadlines after reopening.`,
    confirmText: 'Reopen cycle',
    confirmVariant: 'primary'
  }),
  delete: (c) => ({
    title: 'Delete this draft?',
    message: `"${c.title}" will be removed. It was never launched, so no reviews are lost.`,
    confirmText: 'Delete draft',
    confirmVariant: 'danger'
  })
};

export const ReviewCyclesPage = () => {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState('all');
  const [yearFilter, setYearFilter] = useState('');
  const [formState, setFormState] = useState({ open: false, cycle: null });
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind, cycle }
  const [remindingId, setRemindingId] = useState(null);

  // Load every cycle once; status and year filter on the client so tab counts and KPIs stay whole
  const { data: res, isLoading, isFetching, refetch, error } = useGetReviewCyclesQuery({});
  const cycles = useMemo(() => (Array.isArray(res?.data) ? res.data : []), [res]);

  const [updateStatus, { isLoading: updatingStatus }] = useUpdateCycleStatusMutation();
  const [launchCycle, { isLoading: launching }] = useLaunchReviewCycleMutation();
  const [deleteCycle, { isLoading: deleting }] = useDeleteReviewCycleMutation();
  const [remindCycle] = useRemindCycleMutation();

  const kpi = useMemo(() => {
    const active = cycles.filter((c) => c.status === 'Active');
    const rated = cycles.filter((c) => c.stats?.avgFinalRating != null && c.stats?.finalized > 0);
    const ratedCount = rated.reduce((s, c) => s + c.stats.finalized, 0);
    return {
      active: active.length,
      drafts: cycles.filter((c) => c.status === 'Draft').length,
      inProgress: active.reduce((s, c) => s + Math.max(0, (c.stats?.total || 0) - (c.stats?.finalized || 0)), 0),
      finalizedThisYear: cycles.filter((c) => c.periodYear === THIS_YEAR).reduce((s, c) => s + (c.stats?.finalized || 0), 0),
      avgRating: ratedCount ? rated.reduce((s, c) => s + c.stats.avgFinalRating * c.stats.finalized, 0) / ratedCount : null,
      ratedCount,
      overdue: cycles.filter(isOverdue).length
    };
  }, [cycles]);

  const years = useMemo(() => [...new Set(cycles.map((c) => c.periodYear).filter(Boolean))].sort((a, b) => b - a), [cycles]);
  const byYear = useMemo(() => (yearFilter ? cycles.filter((c) => String(c.periodYear) === yearFilter) : cycles), [cycles, yearFilter]);
  const tabCount = (s) => (s === 'all' ? byYear.length : byYear.filter((c) => c.status === s).length);
  const shown = byYear.filter(
    (c) => (statusTab === 'all' || c.status === statusTab) && (!search.trim() || c.title.toLowerCase().includes(search.trim().toLowerCase()))
  );

  const ask = (kind, cycle) => setConfirm({ kind, cycle });
  const askToggle = (cycle) => ask(cycle.status === 'Active' ? 'close' : 'reopen', cycle);
  const openForm = (cycle = null) => setFormState({ open: true, cycle });

  const runConfirm = async () => {
    if (!confirm) return;
    const { kind, cycle } = confirm;
    try {
      if (kind === 'launch') {
        const r = await launchCycle(cycle._id).unwrap();
        toast.success(`Cycle launched: ${r?.data?.totalReviewsCount ?? 0} reviews created and employees notified`);
      } else if (kind === 'delete') {
        await deleteCycle(cycle._id).unwrap();
        toast.success('Draft deleted');
      } else {
        const status = kind === 'close' ? 'Closed' : 'Active';
        await updateStatus({ id: cycle._id, status }).unwrap();
        toast.success(kind === 'close' ? 'Cycle closed. Submissions are locked.' : 'Cycle reopened');
      }
      setConfirm(null);
      setDetail(null);
    } catch (e) {
      toast.error(e?.data?.message || 'Could not complete that action');
    }
  };

  const remind = async (cycle) => {
    setRemindingId(cycle._id);
    try {
      const r = await remindCycle(cycle._id).unwrap();
      const d = r?.data || {};
      const parts = [`${d.selfReminded ?? 0} employees reminded to finish their self-review`, `${d.managersReminded ?? 0} managers reminded`];
      if (d.withoutManager) parts.push(`${d.withoutManager} reviews have no manager assigned`);
      toast.success('Reminders sent', { description: parts.join(' · ') });
    } catch (e) {
      toast.error(e?.data?.message || 'Could not send reminders');
    } finally {
      setRemindingId(null);
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="cards" />;

  const confirmCopy = confirm ? CONFIRM[confirm.kind](confirm.cycle) : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <CalendarRange className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Appraisal cycles
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Plan review periods, launch them to everyone, chase deadlines and close them when done.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          <Can perform="performance.cycle.manage">
            <button type="button" className={btn.primary} onClick={() => openForm()}>
              <Plus className="h-4 w-4" /> New cycle
            </button>
          </Can>
        </div>
      </header>

      {error && !res && (
        <p className={`${cardCls} p-4 text-sm text-rose-700 dark:text-rose-300`}>{error?.data?.message || 'Could not load the cycles. Refresh to try again.'}</p>
      )}

      <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiTile icon={PlayCircle} label="Active cycles" value={kpi.active} hint="Launched and open for submissions." />
        <KpiTile icon={FilePen} tone="slate" label="Drafts" value={kpi.drafts} hint="Planned but not launched; no reviews exist yet." />
        <KpiTile icon={Hourglass} tone="blue" label="Reviews in progress" value={kpi.inProgress} hint="Reviews in active cycles that are not finalized yet." />
        <KpiTile icon={CheckCircle2} label={`Finalized in ${THIS_YEAR}`} value={kpi.finalizedThisYear} hint={`Finalized reviews in cycles for ${THIS_YEAR}.`} />
        <KpiTile
          icon={Star}
          tone="amber"
          label="Average final rating"
          value={kpi.avgRating == null ? '—' : `${fmtRating(kpi.avgRating)} / 5`}
          hint={kpi.ratedCount ? `Across ${kpi.ratedCount} finalized reviews, each counted once.` : 'Shows once reviews are finalized.'}
        />
        <KpiTile
          icon={AlarmClock}
          tone={kpi.overdue ? 'rose' : 'slate'}
          label="Overdue cycles"
          value={kpi.overdue}
          status={kpi.overdue ? 'critical' : 'good'}
          statusText={kpi.overdue ? 'Needs reminders' : 'On track'}
          hint="Active cycles past the self-review deadline with self-reviews still missing."
        />
      </KpiGrid>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className={tabBarCls} role="tablist" aria-label="Cycle status">
          {STATUS_TABS.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={statusTab === s} className={tabCls(statusTab === s)} onClick={() => setStatusTab(s)}>
              {s === 'all' ? 'All' : s}
              <span className="tabular-nums opacity-80">{tabCount(s)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block sm:w-64">
            <span className="sr-only">Search cycles</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" className={`${inputCls} h-9 pl-9`} placeholder="Search by title" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            Year
            <Select className={`${inputCls} h-9 w-32`} value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
              <option value="">All years</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className={`${cardCls} border-dashed px-6 py-14 text-center`}>
          <CalendarRange className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{cycles.length ? 'No cycles match these filters' : 'No appraisal cycles yet'}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {cycles.length ? 'Try another status, year or search.' : 'Create a cycle to set the review period and deadlines, then launch it to open reviews for everyone.'}
          </p>
          {!cycles.length && (
            <Can perform="performance.cycle.manage">
              <button type="button" className={`${btn.primary} mt-4`} onClick={() => openForm()}>
                <Plus className="h-4 w-4" /> New cycle
              </button>
            </Can>
          )}
        </div>
      ) : (
        <motion.ul variants={staggerList} initial="hidden" animate="show" className="grid gap-4 lg:grid-cols-2">
          {shown.map((c) => {
            const stats = c.stats || {};
            const overdue = isOverdue(c);
            return (
              <motion.li
                key={c._id}
                variants={staggerItem(reduce)}
                whileHover={reduce ? undefined : { y: -2 }}
                transition={springs.snappy}
                className={`${cardCls} flex flex-col gap-4 p-5 transition-shadow hover:shadow-md`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setDetail(c)}
                      className="text-left text-base font-semibold text-slate-900 hover:text-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 dark:text-white dark:hover:text-emerald-300 cursor-pointer"
                    >
                      {c.title}
                    </button>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {periodLabel(c)} · {fmtDate(c.startDate)} to {fmtDate(c.endDate)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <CycleStatusChip status={c.status} />
                    {overdue && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Self-reviews overdue</span>}
                  </div>
                </div>

                <DepartmentChips departments={c.departmentIds} />

                <CycleTimeline {...c} compact />

                <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">Review stages</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{stats.total || 0}</span> reviews
                      {stats.avgFinalRating != null && ` · avg rating ${fmtRating(stats.avgFinalRating)}`}
                    </span>
                  </div>
                  <StageFunnel stats={stats} total={stats.total} />
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-[#1A3125]">
                  <button type="button" className={btn.ghost} onClick={() => setDetail(c)}>
                    Details
                  </button>
                  <Can perform="performance.cycle.manage">
                    {c.status === 'Draft' && (
                      <>
                        <button type="button" className={tintBtn.slate} onClick={() => openForm(c)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button type="button" className={tintBtn.rose} onClick={() => ask('delete', c)}>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                        <button type="button" className={`${btn.primary} ms-auto`} onClick={() => ask('launch', c)}>
                          <PlayCircle className="h-3.5 w-3.5" /> Launch
                        </button>
                      </>
                    )}
                    {c.status === 'Active' && (
                      <>
                        <button type="button" className={tintBtn.slate} onClick={() => openForm(c)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit deadlines
                        </button>
                        <button type="button" className={tintBtn.amber} onClick={() => remind(c)} disabled={remindingId === c._id}>
                          <Bell className={`h-3.5 w-3.5 ${remindingId === c._id ? 'animate-pulse' : ''}`} /> {remindingId === c._id ? 'Sending' : 'Send reminders'}
                        </button>
                        <button type="button" className={tintBtn.rose} onClick={() => ask('close', c)}>
                          <Lock className="h-3.5 w-3.5" /> Close
                        </button>
                        <button type="button" className={`${tintBtn.emerald} ms-auto`} onClick={() => navigate(`/performance/cycles/${c._id}/progress`)}>
                          <BarChart3 className="h-3.5 w-3.5" /> View progress
                        </button>
                      </>
                    )}
                    {c.status === 'Closed' && (
                      <>
                        <button type="button" className={tintBtn.slate} onClick={() => ask('reopen', c)}>
                          <RotateCcw className="h-3.5 w-3.5" /> Reopen
                        </button>
                        <button type="button" className={`${tintBtn.emerald} ms-auto`} onClick={() => navigate(`/performance/cycles/${c._id}/progress`)}>
                          <BarChart3 className="h-3.5 w-3.5" /> View progress
                        </button>
                      </>
                    )}
                  </Can>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}

      <Explainer title="How appraisal cycles work">
        <p>A cycle is one review period, such as Q3 2026 or the 2026 annual review. It starts as a draft, so you can set dates and departments without anyone seeing it.</p>
        <p>Launching creates one review per eligible employee, copies the KPIs from the active template for their designation, and notifies them. Employees whose designation has no template get a review without KPIs, so check template coverage first.</p>
        <p>Each review moves through four stages: the employee rates themselves, the manager rates them, then HR finalizes it with a rating from 1 to 5 and an approved increment.</p>
        <p>Closing a cycle locks every submission; reopening it makes it active again. Approved increments are only recorded here; HR applies them in payroll.</p>
      </Explainer>

      <ReviewCycleDetailModal isOpen={Boolean(detail)} onClose={() => setDetail(null)} cycle={detail} onStatusToggle={askToggle} />

      <ReviewCycleModal isOpen={formState.open} cycle={formState.cycle} onClose={() => setFormState({ open: false, cycle: null })} />

      <ConfirmDialog
        isOpen={Boolean(confirm)}
        title={confirmCopy?.title}
        message={confirmCopy?.message}
        confirmText={confirmCopy?.confirmText}
        confirmVariant={confirmCopy?.confirmVariant}
        icon={confirm?.kind === 'launch' ? PlayCircle : confirm?.kind === 'reopen' ? RotateCcw : confirm?.kind === 'delete' ? Trash2 : Lock}
        details={
          confirm && (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white">{confirm.cycle.title}</p>
              <p>
                {periodLabel(confirm.cycle)} · self-review due {fmtDate(confirm.cycle.selfReviewDeadline)} · manager review due {fmtDate(confirm.cycle.managerReviewDeadline)}
              </p>
            </div>
          )
        }
        isLoading={updatingStatus || launching || deleting}
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
};
