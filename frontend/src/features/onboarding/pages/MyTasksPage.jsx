/**
 * @file MyTasksPage.jsx
 * @description Everyone's own queue of lifecycle tasks: tasks they own on onboarding and exit
 * clearance checklists, plus their own new-hire tasks. Grouped by urgency; complete or undo inline.
 */

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ListChecks, AlarmClock, CalendarDays, CheckCircle2, Hourglass, ChevronDown, PartyPopper } from 'lucide-react';
import { useGetMyTasksQuery } from '../onboardingApi.js';
import { CategoryChip, PersonCell, dueInfo, daysUntil, fmtDate } from '../components/lifecycleKit.jsx';
import { TaskActions } from '../components/onboardingParts.jsx';
import { KpiTile, KpiGrid, Explainer } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, Chip } from '../../projects/components/projectParts.jsx';
import { cardCls, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { motionTokens, springs } from '../../../lib/motion.js';

const TYPES = [
  ['all', 'All'],
  ['onboarding', 'Onboarding'],
  ['offboarding', 'Exit clearance']
];
const TYPE_META = {
  onboarding: { label: 'Onboarding', tone: 'emerald' },
  offboarding: { label: 'Exit clearance', tone: 'violet' }
};
const SECTIONS = [
  ['overdue', 'Overdue', 'Past their due date and still open.'],
  ['today', 'Due today', 'Finish these before the end of the day.'],
  ['upcoming', 'Upcoming', 'Open tasks due later, or with no due date.'],
  ['done', 'Done', 'Completed tasks. Undo one if it was marked by mistake.']
];

const bucketOf = (t) => {
  if (t.completed) return 'done';
  const n = daysUntil(t.dueDate);
  if (n == null) return 'upcoming';
  return n < 0 ? 'overdue' : n === 0 ? 'today' : 'upcoming';
};

export const MyTasksPage = () => {
  const [type, setType] = useState('all');
  const [collapsed, setCollapsed] = useState({ done: true });
  const { data: res, isLoading, isFetching, error, refetch } = useGetMyTasksQuery();
  const tasks = useMemo(() => res?.data || [], [res]);

  const kpi = useMemo(() => {
    const open = tasks.filter((t) => !t.completed);
    return {
      open: open.length,
      overdue: open.filter((t) => bucketOf(t) === 'overdue').length,
      week: open.filter((t) => {
        const n = daysUntil(t.dueDate);
        return n != null && n >= 0 && n <= 7;
      }).length,
      done: tasks.length - open.length
    };
  }, [tasks]);

  const grouped = useMemo(() => {
    const g = { overdue: [], today: [], upcoming: [], done: [] };
    tasks
      .filter((t) => type === 'all' || t.checklistType === type)
      .sort((a, b) => (a.dueDate ? new Date(a.dueDate) : Infinity) - (b.dueDate ? new Date(b.dueDate) : Infinity))
      .forEach((t) => g[bucketOf(t)].push(t));
    g.done.reverse();
    return g;
  }, [tasks, type]);
  const shown = Object.values(grouped).reduce((s, l) => s + l.length, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <ListChecks className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> My tasks
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Onboarding and exit clearance tasks that are yours to do.</p>
        </div>
        <RefreshButton onRefresh={refetch} isFetching={isFetching} />
      </header>

      {isLoading && !res ? (
        <ScreenSkeleton variant="table" />
      ) : error && !res ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} title="Could not load your tasks" />
      ) : (
        <>
          <KpiGrid>
            <KpiTile icon={Hourglass} tone="blue" label="Open" value={kpi.open} hint="Tasks waiting for you, across all checklists." />
            <KpiTile
              icon={AlarmClock}
              tone={kpi.overdue ? 'rose' : 'slate'}
              label="Overdue"
              value={kpi.overdue}
              status={kpi.overdue ? 'critical' : 'good'}
              statusText={kpi.overdue ? 'Needs attention' : 'Nothing overdue'}
              hint="Open tasks whose due date has passed."
            />
            <KpiTile icon={CalendarDays} tone="amber" label="Due this week" value={kpi.week} hint="Open tasks due today or in the next 7 days." />
            <KpiTile icon={CheckCircle2} label="Done" value={kpi.done} hint="Tasks you have completed; cancelled checklists are left out." />
          </KpiGrid>

          <div className={tabBarCls} role="tablist" aria-label="Filter by checklist type">
            {TYPES.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={type === k} className={tabCls(type === k)} onClick={() => setType(k)}>
                {l} <span className="tabular-nums opacity-80">{k === 'all' ? tasks.length : tasks.filter((t) => t.checklistType === k).length}</span>
              </button>
            ))}
          </div>

          {shown === 0 ? (
            <EmptyState
              icon={PartyPopper}
              title={tasks.length ? 'Nothing of this type' : 'You are all caught up'}
              description={
                tasks.length
                  ? 'Switch the filter to see your other tasks.'
                  : 'No onboarding or exit clearance tasks are waiting for you. New ones appear here when a checklist assigns you.'
              }
            />
          ) : (
            SECTIONS.map(([key, title, sub]) =>
              grouped[key].length ? (
                <TaskSection
                  key={key}
                  title={title}
                  subtitle={sub}
                  tasks={grouped[key]}
                  tone={key === 'overdue' ? 'rose' : key === 'today' ? 'amber' : key === 'done' ? 'emerald' : 'slate'}
                  open={!collapsed[key]}
                  onToggle={() => setCollapsed((c) => ({ ...c, [key]: !c[key] }))}
                />
              ) : null
            )
          )}

          <Explainer title="How my tasks work">
            <p>This list holds every onboarding or exit clearance task you own, plus the new-hire tasks on your own onboarding.</p>
            <p>Tasks are grouped by urgency: overdue first, then due today, then everything later. Cancelled checklists drop off the list.</p>
            <p>Mark a task done and add a note if the next person needs context. Use Undo if you marked one by mistake.</p>
            <p>Some tasks have rules: an IT exit task cannot be completed while the leaver still holds company assets. If that happens, the message tells you which ones.</p>
          </Explainer>
        </>
      )}
    </div>
  );
};

function TaskSection({ title, subtitle, tasks, tone, open, onToggle }) {
  const reduce = useReducedMotion();
  const id = `section-${title.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <section className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-lg text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40"
      >
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
        <Chip meta={{ label: String(tasks.length), tone }} />
        <span className="hidden text-sm text-slate-500 dark:text-slate-400 sm:inline">{subtitle}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={reduce ? { duration: motionTokens.duration.instant } : springs.gentle}
            className="overflow-hidden"
          >
            <StaggerList className="space-y-3">
              {tasks.map((t) => (
                <StaggerItem key={t._id}>
                  <TaskCard task={t} />
                </StaggerItem>
              ))}
            </StaggerList>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function TaskCard({ task: t }) {
  return (
    <article className={`${cardCls} flex flex-col gap-4 p-4 transition-shadow hover:shadow-md sm:flex-row sm:items-start`}>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip meta={TYPE_META[t.checklistType] || { label: t.checklistType, tone: 'slate' }} />
          <CategoryChip category={t.category} />
          <Chip meta={t.completed ? { label: `Done ${fmtDate(t.completedAt)}`, tone: 'emerald' } : dueInfo(t.dueDate)} />
        </div>
        <p className={`text-sm font-semibold ${t.completed ? 'text-slate-500 line-through dark:text-slate-400' : 'text-slate-900 dark:text-white'}`}>{t.title}</p>
        {t.description && <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t.description}</p>}
        <PersonCell
          size="sm"
          employee={{ name: t.employeeName, employeeCode: t.employeeCode, avatar: t.employeeAvatar }}
          sub={t.isSelf ? 'Your own task' : `${t.checklistType === 'offboarding' ? 'Leaving' : 'Joining'}${t.employeeCode ? ` · ${t.employeeCode}` : ''}`}
        />
        {t.notes && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-[#0A110D] dark:text-slate-300">{t.notes}</p>}
      </div>
      <TaskActions task={t} />
    </article>
  );
}
