/**
 * @file MyTimesheetPage.jsx
 * @description My week: log time per task and day, edit drafts and rejected entries, submit the
 * week for approval. Submitted and approved entries are locked.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Rows 22.3, 22.4)
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Clock, Plus, Send, Loader2, Timer, Receipt, AlertTriangle, FileClock } from 'lucide-react';
import { toast } from 'sonner';
import { useGetMyWeeklyTimesheetsQuery, useSubmitWeekTimesheetsMutation, useGetProjectsQuery } from '../projectsApi.js';
import { TimesheetWeeklyGrid } from '../components/TimesheetWeeklyGrid.jsx';
import { TimesheetEntryDialog } from '../components/timesheetEntryDialog.jsx';
import { WeekSwitcher, mondayOf, r2, dayName, dayNum, isEditable, isoDay, isFutureDay } from '../components/timesheetParts.jsx';
import { useProjectAccess } from '../components/projectParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { btn, cardCls, Dialog, Progress } from '../../../components/common/kit.jsx';
import { Stat, Empty } from '../../recruitment/components/recruitmentParts.jsx';
import { useSafeMotion } from '../../../lib/motion.js';

const EXPECTED_WEEK = 40;

export const MyTimesheetPage = () => {
  const { canLogTime } = useProjectAccess();
  const enter = useSafeMotion();
  const [monday, setMonday] = useState(() => mondayOf());
  const [dialog, setDialog] = useState(null); // { entry } | { preset }
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const weekStartDate = monday.toISOString();
  // A week that has not started yet cannot take any time
  const weekNotStarted = isFutureDay(isoDay(monday));
  const { data: res, isLoading, isFetching, refetch } = useGetMyWeeklyTimesheetsQuery({ weekStartDate });
  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 }, { skip: !canLogTime });
  const [submitWeek, { isLoading: submitting }] = useSubmitWeekTimesheetsMutation();

  const entries = useMemo(() => res?.data?.entries || [], [res]);
  const projects = projectsRes?.data || [];

  const total = r2(entries.reduce((s, e) => s + e.hours, 0));
  const billable = r2(entries.filter((e) => e.isBillable).reduce((s, e) => s + e.hours, 0));
  const toSubmit = entries.filter(isEditable);
  const rejected = entries.filter((e) => e.status === 'rejected');
  const counts = entries.reduce((m, e) => ({ ...m, [e.status]: (m[e.status] || 0) + 1 }), {});

  const doSubmit = async () => {
    try {
      const r = await submitWeek({ weekStartDate }).unwrap();
      toast.success(r?.message || `Submitted ${toSubmit.length} entries for approval`);
      setConfirmSubmit(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not submit the week. Try again.');
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="matrix" />;

  const weekStatus = !entries.length ? 'Nothing logged' : toSubmit.length ? `${toSubmit.length} to submit` : counts.submitted ? 'Waiting for approval' : 'Approved';

  return (
    <motion.div className="space-y-5" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Clock className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> My timesheet
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Log hours against your tasks, then submit the week for approval.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {canLogTime && (
            <>
              <button type="button" className={btn.quiet} onClick={() => setDialog({ preset: null })} disabled={weekNotStarted} title={weekNotStarted ? 'This week has not started yet' : undefined}>
                <Plus className="h-4 w-4" /> Log time
              </button>
              {toSubmit.length > 0 && (
                <button type="button" className={btn.primary} onClick={() => setConfirmSubmit(true)} disabled={submitting}>
                  <Send className="h-4 w-4" /> Submit week ({toSubmit.length})
                </button>
              )}
            </>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekSwitcher monday={monday} onChange={setMonday} weekNumber={res?.data?.weekNumber} />
        <span className="text-xs text-slate-500 dark:text-slate-400">{weekStatus}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={`${cardCls} p-4`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Week total</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {total}h <span className="text-sm font-medium text-slate-400">of {EXPECTED_WEEK}h</span>
          </p>
          <Progress value={(total / EXPECTED_WEEK) * 100} label="Week total against 40 hours" className="mt-2" />
          <p className="mt-1.5 text-[11px] text-slate-400">{total >= EXPECTED_WEEK ? 'Full week logged' : `${r2(EXPECTED_WEEK - total)}h left to reach ${EXPECTED_WEEK}h`}</p>
        </div>
        <Stat label="Billable" value={`${billable}h`} hint={total ? `${Math.round((billable / total) * 100)}% of this week` : 'No hours yet'} icon={Receipt} tone="emerald" />
        <Stat label="Drafts to submit" value={toSubmit.length} hint={counts.submitted ? `${counts.submitted} waiting for approval` : counts.approved ? `${counts.approved} approved` : 'Submit when the week is done'} icon={FileClock} tone="blue" />
        <Stat label="Rejected" value={rejected.length} hint={rejected.length ? 'Fix them and submit again' : 'Nothing returned'} icon={AlertTriangle} tone={rejected.length ? 'rose' : 'slate'} />
      </div>

      {rejected.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-500/30 dark:bg-rose-500/5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-rose-800 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Returned for changes
          </h2>
          <ul className="mt-2 space-y-1.5">
            {rejected.map((e) => (
              <li key={e._id} className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-200">
                  <b className="tabular-nums">{dayName(e.date)} {dayNum(e.date)}</b> · {e.projectId?.code} {e.taskId?.taskCode ? `· ${e.taskId.taskCode}` : ''} · {e.hours}h
                  <span className="block text-rose-700 dark:text-rose-300">{e.rejectionReason || 'No reason given'}</span>
                </span>
                {canLogTime && (
                  <button type="button" className={btn.ghost} onClick={() => setDialog({ entry: e })}>
                    Fix entry
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {entries.length === 0 ? (
        <Empty
          icon={Timer}
          title="No time logged this week"
          action={
            canLogTime && (
              <button type="button" className={btn.primary} onClick={() => setDialog({ preset: null })} disabled={weekNotStarted}>
                <Plus className="h-4 w-4" /> Log time
              </button>
            )
          }
        >
          {canLogTime ? (weekNotStarted ? 'This week has not started yet. Time can be logged for today or earlier days.' : 'Log the hours you spent on each task. You can edit drafts until you submit the week.') : 'You do not have permission to log time.'}
        </Empty>
      ) : (
        <TimesheetWeeklyGrid monday={monday} entries={entries} canLog={canLogTime} onOpenEntry={(entry) => setDialog({ entry })} onAdd={(preset) => setDialog({ preset })} />
      )}

      <TimesheetEntryDialog
        open={!!dialog}
        onClose={() => setDialog(null)}
        entry={dialog?.entry || null}
        preset={dialog?.preset || null}
        monday={monday}
        entries={entries}
        projects={projects}
        canLog={canLogTime}
      />

      <Dialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        busy={submitting}
        icon={Send}
        title="Submit this week?"
        subtitle={`${toSubmit.length} entries, ${r2(toSubmit.reduce((s, e) => s + e.hours, 0))}h`}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirmSubmit(false)} disabled={submitting}>
              Cancel
            </button>
            <button type="button" className={btn.primary} onClick={doSubmit} disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit {toSubmit.length} entries
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Submitted entries go to your approver and are locked until they decide. {total < EXPECTED_WEEK && `This week has ${total}h, below the expected ${EXPECTED_WEEK}h.`}
        </p>
      </Dialog>
    </motion.div>
  );
};
