/**
 * @file LeaveTypesPage.jsx
 * @description Leave types (categories) employees can apply for. leave.settings:all (and Super Admin)
 * can add, edit, archive, restore and permanently delete unused archived types; everyone else reads.
 */

import React, { useState, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Trash2,
  Layers,
  Wallet,
  Paperclip,
  Search,
  X,
  RefreshCw,
  List,
  LayoutGrid,
  Repeat,
  Users
} from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { StatCard } from '../../../components/common/StatCard.jsx';
import { DataTable } from '../../../components/common/DataTable.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import {
  useGetLeaveTypesQuery,
  useDeleteLeaveTypeMutation,
  useRestoreLeaveTypeMutation,
  usePermanentDeleteLeaveTypeMutation
} from '../leavesApi.js';
import { LeaveTypeModal } from '../components/LeaveTypeModal.jsx';
import { cn } from '../../../lib/utils.js';

const iconBtn = 'w-8 h-8 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

const isArchived = (t) => t.isArchived || t.isActive === false;
const usageCount = (t) => (t.usage?.leaves || 0) + (t.usage?.encashments || 0);
const ELIGIBILITY = { female: 'Women only', male: 'Men only' };

function PayBadge({ paid }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap',
        paid
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
          : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60'
      )}
    >
      <Wallet className="w-3 h-3" />
      {paid ? 'Paid' : 'Unpaid'}
    </span>
  );
}

function RuleChips({ t }) {
  const chips = [];
  if (t.carryForwardMax > 0) chips.push({ icon: Repeat, text: `Carry up to ${t.carryForwardMax}d`, cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300' });
  if (t.requiresAttachment) chips.push({ icon: Paperclip, text: `Document if ${t.minDaysForAttachment}+ days`, cls: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' });
  if (ELIGIBILITY[t.genderConstraint]) chips.push({ icon: Users, text: ELIGIBILITY[t.genderConstraint], cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' });
  if (!chips.length) return <span className="text-xs text-slate-400">No extra rules</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map(({ icon: Icon, text, cls }) => (
        <span key={text} className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap', cls)}>
          <Icon className="w-3 h-3" />
          {text}
        </span>
      ))}
    </div>
  );
}

function TypeSummary({ t }) {
  if (!t) return null;
  return (
    <div className="flex items-center gap-3">
      <span className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex flex-col items-center justify-center shrink-0">
        <span className="text-base font-extrabold leading-none tabular-nums">{t.daysPerYear}</span>
        <span className="text-[9px] leading-none mt-0.5">days</span>
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
          {t.name} <span className="ml-1 font-mono text-[11px] text-slate-500">{t.code}</span>
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.usage ? `${t.usage.leaves} leave request(s), ${t.usage.encashments} encashment(s)` : '—'}
          {t.usage?.pendingLeaves ? ` · ${t.usage.pendingLeaves} pending` : ''}
        </p>
      </div>
    </div>
  );
}

export function LeaveTypesPage() {
  const { canScope } = usePermission();
  const canManage = canScope('leave.settings', 'all');

  const [tab, setTab] = useState('all');
  const [viewMode, setViewMode] = useState('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { currentData: response, isFetching, refetch } = useGetLeaveTypesQuery({});
  const isLoading = isFetching && !response;
  const all = response?.data || [];

  const [archiveLeaveType, { isLoading: isArchiving }] = useDeleteLeaveTypeMutation();
  const [restoreLeaveType, { isLoading: isRestoring }] = useRestoreLeaveTypeMutation();
  const [permanentDeleteLeaveType, { isLoading: isDeleting }] = usePermanentDeleteLeaveTypeMutation();

  const active = all.filter((t) => !isArchived(t));
  const archived = all.filter(isArchived);
  const counts = {
    all: active.length,
    paid: active.filter((t) => t.isPaid).length,
    unpaid: active.filter((t) => !t.isPaid).length,
    proof: active.filter((t) => t.requiresAttachment).length,
    carry: active.filter((t) => t.carryForwardMax > 0).length,
    archive: archived.length
  };
  // Paid days an employee open to every type gets (gender-limited types excluded)
  const paidDaysForEveryone = active.filter((t) => t.isPaid && (t.genderConstraint || 'any') === 'any').reduce((s, t) => s + (t.daysPerYear || 0), 0);

  const tabs = [
    { id: 'all', label: 'All', on: 'bg-[#00C471] text-white' },
    { id: 'paid', label: 'Paid', on: 'bg-emerald-700 text-white' },
    { id: 'unpaid', label: 'Unpaid', on: 'bg-amber-500 text-white' },
    { id: 'proof', label: 'Needs document', on: 'bg-violet-600 text-white' },
    { id: 'carry', label: 'Carries forward', on: 'bg-sky-600 text-white' },
    ...(canManage ? [{ id: 'archive', label: 'Archive', on: 'bg-slate-700 text-white dark:bg-slate-600' }] : [])
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'all';

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (activeTab === 'archive' ? archived : active).filter((t) => {
      if (activeTab === 'paid' && !t.isPaid) return false;
      if (activeTab === 'unpaid' && t.isPaid) return false;
      if (activeTab === 'proof' && !t.requiresAttachment) return false;
      if (activeTab === 'carry' && !(t.carryForwardMax > 0)) return false;
      if (!q) return true;
      return [t.name, t.code, t.description].filter(Boolean).some((v) => v.toLowerCase().includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, activeTab, searchQuery]);

  const run = async (promise, success, close) => {
    try {
      await promise.unwrap();
      toast.success(success);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Something went wrong');
    } finally {
      close();
    }
  };

  const openEdit = (t) => {
    setSelected(t);
    setIsModalOpen(true);
  };

  const renderActions = (t) => {
    if (!canManage) return null;
    if (isArchived(t)) {
      const inUse = usageCount(t) > 0;
      return (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setRestoreTarget(t)}
            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(t)}
            disabled={inUse}
            aria-label={`Delete ${t.name} permanently`}
            title={inUse ? 'In use by past requests: keep it archived' : 'Delete permanently'}
            className={cn(iconBtn, 'border-rose-200 dark:border-rose-800/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => openEdit(t)}
          aria-label={`Edit ${t.name}`}
          title="Edit"
          className={cn(iconBtn, 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40')}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setArchiveTarget(t)}
          aria-label={`Archive ${t.name}`}
          title="Archive"
          className={cn(iconBtn, 'border-slate-200 dark:border-slate-700 text-amber-600 hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40')}
        >
          <Archive className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const columns = [
    {
      header: 'Leave type',
      accessor: (t) => (
        <div className="min-w-0 max-w-sm">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">{t.name}</span>
            <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{t.code}</span>
          </div>
          {t.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1" title={t.description}>{t.description}</p>}
        </div>
      )
    },
    {
      header: 'Days / year',
      width: '110px',
      accessor: (t) => (
        <span className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
          {t.daysPerYear}
          <span className="ml-1 text-[11px] font-medium text-slate-400">days</span>
        </span>
      )
    },
    { header: 'Pay', width: '100px', accessor: (t) => <PayBadge paid={t.isPaid} /> },
    { header: 'Rules', accessor: (t) => <RuleChips t={t} /> },
    ...(canManage
      ? [
          {
            header: 'In use',
            width: '120px',
            accessor: (t) =>
              t.usage ? (
                <div className="text-xs tabular-nums">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{t.usage.leaves}</span>
                  <span className="text-slate-500"> requests</span>
                  {t.usage.encashments > 0 && <span className="block text-slate-500">{t.usage.encashments} encashments</span>}
                  {t.usage.pendingLeaves > 0 && <span className="block text-amber-600 dark:text-amber-400">{t.usage.pendingLeaves} pending</span>}
                </div>
              ) : (
                <span className="text-slate-400">—</span>
              )
          },
          { header: 'Actions', align: 'right', width: '120px', accessor: renderActions }
        ]
      : [])
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Types"
        subtitle="Kinds of leave employees can apply for, with yearly days and rules."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-emerald-500/60 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin text-emerald-500')} />
              Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setIsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add leave type
              </button>
            )}
          </div>
        }
      />

      {isLoading ? (
        <ScreenSkeleton variant="table" title="Leave Types" message="Loading leave types…" rows={5} />
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard icon={Layers} label="Active leave types" value={counts.all} caption={`${counts.paid} paid · ${counts.unpaid} unpaid`} variant="emerald" />
            <StatCard icon={Wallet} label="Paid days a year" value={paidDaysForEveryone} caption="For types open to everyone" variant="blue" />
            <StatCard icon={Paperclip} label="Need a document" value={counts.proof} caption="Ask for proof on longer leave" variant="purple" />
          </section>

          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div role="tablist" aria-label="Filter leave types" className="flex items-center gap-1 overflow-x-auto scrollbar-none p-1 bg-slate-100/80 dark:bg-slate-800/60 rounded-xl">
                {tabs.map((t) => {
                  const on = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => setTab(t.id)}
                      className={cn(
                        'flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer',
                        on ? cn(t.on, 'shadow-xs') : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800'
                      )}
                    >
                      {t.label}
                      <span className={cn('min-w-5 px-1.5 rounded-full text-[10px] font-bold tabular-nums leading-4', on ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                        {counts[t.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or code"
                    aria-label="Search leave types"
                    className="w-full h-9 pl-9 pr-8 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 shrink-0">
                  {[
                    { id: 'table', icon: List, label: 'Table view' },
                    { id: 'card', icon: LayoutGrid, label: 'Card view' }
                  ].map(({ id, icon: Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setViewMode(id)}
                      aria-label={label}
                      aria-pressed={viewMode === id}
                      className={cn(
                        'w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer',
                        viewMode === id ? 'bg-white dark:bg-slate-900 text-[#00C471] shadow-xs' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {activeTab === 'archive' && visible.length > 0 && (
              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
                Archived types can’t be applied for. Restore one to use it again. Types used by past requests or encashments can’t be deleted, so their history keeps its name.
              </p>
            )}

            {visible.length === 0 ? (
              <div className="py-16 text-center">
                <span className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-[#00C471] flex items-center justify-center">
                  <Layers className="w-6 h-6" />
                </span>
                <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  {searchQuery ? `Nothing matches "${searchQuery}"` : activeTab === 'archive' ? 'The archive is empty' : 'No leave types here yet'}
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {searchQuery ? 'Try a name like "Sick" or a code like "ANNUAL".' : canManage && activeTab === 'all' ? 'Add the first leave type so employees can apply.' : 'Leave types your HR team adds will show up here.'}
                </p>
              </div>
            ) : viewMode === 'table' ? (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <DataTable columns={columns} data={visible} showSearch={false} minWidth={canManage ? 900 : 700} />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visible.map((t) => (
                  <article key={t._id} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3 hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.name}</h3>
                        <span className="font-mono text-[10px] font-semibold text-slate-500">{t.code}</span>
                      </div>
                      <span className="text-right">
                        <span className="block text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white leading-none">{t.daysPerYear}</span>
                        <span className="text-[11px] text-slate-400">days / year</span>
                      </span>
                    </div>
                    {t.description && <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">{t.description}</p>}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PayBadge paid={t.isPaid} />
                      <RuleChips t={t} />
                    </div>
                    {canManage && (
                      <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">{t.usage ? `${t.usage.leaves} requests${t.usage.encashments ? ` · ${t.usage.encashments} encashments` : ''}${t.usage.pendingLeaves ? ` · ${t.usage.pendingLeaves} pending` : ''}` : ''}</span>
                        {renderActions(t)}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {isModalOpen && (
        <LeaveTypeModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelected(null);
          }}
          leaveType={selected}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        icon={Archive}
        confirmVariant="warning"
        title="Archive this leave type?"
        message={
          archiveTarget?.usage?.pendingLeaves
            ? `Employees can no longer apply for it. ${archiveTarget.usage.pendingLeaves} pending request(s) still use it, so decide them before or after archiving. Past records keep it, and you can restore it any time.`
            : 'Employees can no longer apply for it and it leaves their balances. Past records keep it, and you can restore it any time.'
        }
        details={<TypeSummary t={archiveTarget} />}
        confirmText="Archive leave type"
        isLoading={isArchiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => run(archiveLeaveType(archiveTarget._id), `'${archiveTarget.name}' archived`, () => setArchiveTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        icon={RotateCcw}
        title="Restore this leave type?"
        message="Employees can apply for it again and it is added back to their balances for this year."
        details={<TypeSummary t={restoreTarget} />}
        confirmText="Restore leave type"
        isLoading={isRestoring}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => run(restoreLeaveType(restoreTarget._id), `'${restoreTarget.name}' restored`, () => setRestoreTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        icon={Trash2}
        confirmVariant="danger"
        title="Delete this leave type forever?"
        message="It has never been used, so nothing else changes. This cannot be undone."
        details={<TypeSummary t={deleteTarget} />}
        requireText="DELETE"
        confirmText="Delete forever"
        isLoading={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => run(permanentDeleteLeaveType(deleteTarget._id), `'${deleteTarget.name}' deleted`, () => setDeleteTarget(null))}
      />
    </div>
  );
}

export default LeaveTypesPage;
