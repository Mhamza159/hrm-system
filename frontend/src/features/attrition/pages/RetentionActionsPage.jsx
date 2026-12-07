/**
 * @file RetentionActionsPage.jsx
 * @description Every retention action in the user's scope: what is open, what is overdue, what got done
 * and whether risk went down afterwards. Managers can complete, cancel and reassign actions here.
 */

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ListTodo, AlarmClock, CheckCircle2, TrendingDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useGetRetentionActionsQuery, useGetActionOwnersQuery, useUpdateRetentionActionMutation } from '../attritionApi.js';
import { AttritionHeader, AttritionTabs, useAttritionAccess } from '../components/attritionParts.jsx';
import { ActionRow, DoneDialog, EditDialog } from '../components/actionsParts.jsx';
import { PageSkeleton } from '../components/departmentParts.jsx';
import { KpiTile, KpiGrid, ChartCard, ChartEmpty } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { StaggerList, StaggerItem, btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const PAGE = 10;
const TABS = [
  { key: 'open', label: 'Open', params: { status: 'open' }, empty: 'No open actions. Add one from an employee’s risk profile.' },
  { key: 'overdue', label: 'Overdue', params: { overdue: 'true' }, empty: 'No overdue actions — nice.' },
  { key: 'done', label: 'Done', params: { status: 'done' }, empty: 'Nothing completed yet. Finished actions and their outcomes show up here.' },
  { key: 'cancelled', label: 'Cancelled', params: { status: 'cancelled' }, empty: 'No cancelled actions.' },
  { key: 'all', label: 'All', params: {}, empty: 'No retention actions yet. Open an employee at risk and add the first step.' }
];

export const RetentionActionsPage = () => {
  const { canManage } = useAttritionAccess();
  const [tab, setTab] = useState('open');
  const [ownerId, setOwnerId] = useState('');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [doneFor, setDoneFor] = useState(null);
  const [editFor, setEditFor] = useState(null);
  const [update, { isLoading: cancelling }] = useUpdateRetentionActionMutation();

  const who = mine ? { mine: 'true' } : ownerId ? { ownerId } : {};
  const current = TABS.find((x) => x.key === tab);
  const list = useGetRetentionActionsQuery({ ...who, ...current.params, page, limit: PAGE });
  const { data: owners = [] } = useGetActionOwnersQuery(undefined, { skip: !canManage });

  const rows = list.data?.data || [];
  const meta = list.data?.meta;
  const pages = meta?.pages || 1;
  const total = meta?.total ?? rows.length;

  // KPI counts come from the server over the whole scoped set (not just this page)
  const kpi = useMemo(() => {
    const c = meta?.counts || {};
    return { open: c.open || 0, overdue: c.overdue || 0, done30: c.done30 || 0, drop: c.avgRiskDrop ?? null, dropN: c.riskDropSample || 0 };
  }, [meta]);

  const cancel = async (a) => {
    try {
      await update({ id: a._id, status: 'cancelled' }).unwrap();
      toast.success('Action cancelled');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not cancel the action');
    }
  };
  const go = (fn) => (v) => {
    fn(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <AttritionHeader title="Retention actions" subtitle="The steps agreed to keep people at risk, who owns them and how they turned out." />
      <AttritionTabs />

      {list.isLoading ? (
        <PageSkeleton tiles={3} />
      ) : list.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          Retention actions could not be loaded.
          <button type="button" onClick={list.refetch} className={btn.quiet}>Retry</button>
        </div>
      ) : (
        <>
          <KpiGrid cols={kpi.drop == null ? 'sm:grid-cols-3' : 'sm:grid-cols-2 xl:grid-cols-4'}>
            <KpiTile icon={ListTodo} tone="blue" label="Open" value={kpi.open} hint="Actions not yet done or cancelled." />
            <KpiTile icon={AlarmClock} tone="rose" label="Overdue" value={kpi.overdue} hint="Open actions past their due date." />
            <KpiTile icon={CheckCircle2} label="Completed in last 30 days" value={kpi.done30} hint="Marked done in the past 30 days." />
            {kpi.drop != null && (
              <KpiTile
                icon={TrendingDown}
                tone="violet"
                label="Average risk change after done"
                value={`${kpi.drop > 0 ? '−' : kpi.drop < 0 ? '+' : ''}${Math.abs(Math.round(kpi.drop))} pts`}
                hint={`Score when the action was created vs the employee's score now, across ${kpi.dropN} completed ${kpi.dropN === 1 ? 'action' : 'actions'}. Other things also move scores.`}
              />
            )}
          </KpiGrid>

          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div role="group" aria-label="Action status" className={tabBarCls}>
              {TABS.map((x) => (
                <button key={x.key} type="button" aria-pressed={tab === x.key} onClick={() => go(setTab)(x.key)} className={tabCls(tab === x.key)}>
                  {x.label}
                  {x.key === 'overdue' && kpi.overdue > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{kpi.overdue}</span>}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canManage && (
                <Select aria-label="Owner" value={ownerId} disabled={mine} onChange={(e) => go(setOwnerId)(e.target.value)} className={`${inputCls} h-9 w-48 disabled:opacity-50`}>
                  <option value="">All owners</option>
                  {owners.map((o) => (
                    <option key={o._id} value={o._id}>{o.name}</option>
                  ))}
                </Select>
              )}
              <button type="button" aria-pressed={mine} onClick={() => go(setMine)(!mine)} className={mine ? `${btn.quiet} border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200` : btn.quiet}>
                Assigned to me
              </button>
            </div>
          </div>

          {list.isFetching && !list.data ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />)}</div>
          ) : list.isError ? (
            <ChartCard title="Could not load this list" bodyClass="px-5 pb-5">
              <button type="button" onClick={list.refetch} className={btn.quiet}>Retry</button>
            </ChartCard>
          ) : !rows.length ? (
            <ChartCard title={current.label} bodyClass="px-5 pb-2">
              <ChartEmpty>{mine || ownerId ? `${current.empty} (filtered by owner)` : current.empty}</ChartEmpty>
            </ChartCard>
          ) : (
            <>
              <StaggerList key={`${tab}-${page}`} className="space-y-3">
                {rows.map((a) => (
                  <StaggerItem key={a._id}>
                    <ActionRow a={a} canManage={canManage} onDone={setDoneFor} onEdit={setEditFor} onCancel={cancel} busy={cancelling} />
                  </StaggerItem>
                ))}
              </StaggerList>
              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{total} actions · page {Math.min(page, pages)} of {pages}</span>
                  <div className="flex gap-1.5">
                    <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn.quiet}><ChevronLeft className="h-4 w-4" /></button>
                    <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)} className={btn.quiet}><ChevronRight className="h-4 w-4" /></button>
                  </div>
                </nav>
              )}
            </>
          )}
        </>
      )}

      {canManage && (
        <>
          <DoneDialog key={`done-${doneFor?._id}`} action={doneFor} onClose={() => setDoneFor(null)} />
          <EditDialog key={`edit-${editFor?._id}`} action={editFor} owners={owners} onClose={() => setEditFor(null)} />
        </>
      )}
    </div>
  );
};
