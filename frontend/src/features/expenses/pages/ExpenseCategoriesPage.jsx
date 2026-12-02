/**
 * @file ExpenseCategoriesPage.jsx
 * @description Expense categories and their limits, with how much each is used this month, and an
 * Archive for categories taken out of use.
 * - Permission: expense.settings for every change, the usage figures and the Archive tab
 * - Lifecycle: Archive (closed to claims) → Restore, or Delete forever (refused while claims use it)
 */

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { motion, useReducedMotion } from 'motion/react';
import { Archive, Pencil, Plus, Receipt, RotateCcw, Search, Tag, Trash2 } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { CountUp, Progress, StaggerList, StaggerItem, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import {
  useGetExpenseCategoriesQuery,
  useDeleteExpenseCategoryMutation,
  useGetArchivedExpenseCategoriesQuery,
  useRestoreExpenseCategoryMutation,
  usePermanentDeleteExpenseCategoryMutation,
  useGetExpenseCategoryUsageQuery
} from '../expensesApi.js';
import ExpenseCategoryModal from '../components/ExpenseCategoryModal.jsx';
import ExpenseCategoryDetailModal from '../components/ExpenseCategoryDetailModal.jsx';
import { CategoryPill, pkr, formatDay } from '../components/expenseUi.jsx';

const limitLabel = (paisa) => (paisa > 0 ? pkr(paisa) : 'No limit');

function Summary({ category }) {
  if (!category) return null;
  return (
    <dl className="mt-3 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-[#0A110D]">
      <div className="col-span-3">
        <dt className="text-slate-500">Category</dt>
        <dd className="font-semibold text-slate-900 dark:text-white">{category.name}</dd>
      </div>
      <div>
        <dt className="text-slate-500">Code</dt>
        <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200">{category.code}</dd>
      </div>
      <div>
        <dt className="text-slate-500">Per claim</dt>
        <dd className="tabular-nums text-slate-800 dark:text-slate-200">{limitLabel(category.maxLimitPaisa)}</dd>
      </div>
      {category.claimCount !== undefined && (
        <div>
          <dt className="text-slate-500">Claims using it</dt>
          <dd className="tabular-nums text-slate-800 dark:text-slate-200">{category.claimCount}</dd>
        </div>
      )}
    </dl>
  );
}

export default function ExpenseCategoriesPage() {
  const reduce = useReducedMotion();
  const { can } = usePermission();
  const canManage = can('expense.settings', 'ExpenseCategory');

  const [tab, setTab] = useState('active');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(undefined); // undefined closed, null new, object edit
  const [detail, setDetail] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [purgeTarget, setPurgeTarget] = useState(null);

  const { data, isLoading, isFetching, error, refetch } = useGetExpenseCategoriesQuery();
  const archivedQ = useGetArchivedExpenseCategoriesQuery(undefined, { skip: !canManage });
  const usageQ = useGetExpenseCategoryUsageQuery(undefined, { skip: !canManage });
  const [archiveCategory, { isLoading: archiving }] = useDeleteExpenseCategoryMutation();
  const [restoreCategory, { isLoading: restoring }] = useRestoreExpenseCategoryMutation();
  const [purgeCategory, { isLoading: purging }] = usePermanentDeleteExpenseCategoryMutation();

  const categories = useMemo(() => data?.data || [], [data]);
  const archived = archivedQ.data?.data || [];
  const usage = usageQ.data?.data || {};
  const onArchive = tab === 'archive' && canManage;

  const term = q.trim().toLowerCase();
  const matches = (c) => !term || [c.name, c.code, c.description].some((v) => (v || '').toLowerCase().includes(term));
  const activeRows = categories.filter(matches).sort((a, b) => (usage[b._id]?.claimedMonth || 0) - (usage[a._id]?.claimedMonth || 0));
  const archiveRows = archived.filter(matches);
  const maxMonth = Math.max(1, ...categories.map((c) => usage[c._id]?.claimedMonth || 0));

  if (isLoading && !data) return <ScreenSkeleton variant="table" />;

  const run = async (mutation, target, success, close) => {
    try {
      await mutation(target._id).unwrap();
      toast.success(success);
      close(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Something went wrong. Try again.');
    }
  };

  const monthTotal = Object.values(usage).reduce((s, u) => s + (u.claimedMonth || 0), 0);
  const stats = [
    { label: 'Open for claims', value: categories.filter((c) => c.isActive).length, sub: `${categories.length} categories in total` },
    { label: 'Receipt required', value: categories.filter((c) => c.requiresReceipt).length, sub: 'claims refused without one' },
    { label: 'With a monthly limit', value: categories.filter((c) => c.monthlyLimitPaisa > 0).length, sub: 'per employee, each month' },
    ...(canManage ? [{ label: 'Claimed this month', value: monthTotal / 100, money: true, sub: `${Object.values(usage).reduce((s, u) => s + (u.claimsMonth || 0), 0)} claims` }] : [])
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories and limits"
        description="What employees can claim, how much per claim and per month, and when a receipt is needed."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton
              onRefresh={() => {
                refetch();
                if (canManage) {
                  archivedQ.refetch();
                  usageQ.refetch();
                }
              }}
              isFetching={isFetching || archivedQ.isFetching || usageQ.isFetching}
            />
            <Can I="expense.settings" a="ExpenseCategory">
              <button type="button" className={btn.primary} onClick={() => setEditing(null)}>
                <Plus className="h-4 w-4" /> Add category
              </button>
            </Can>
          </div>
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden', stats.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {stats.map((s, i) => (
          <StaggerItem as="div" key={s.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{s.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {s.money && <span className="mr-1 text-base">PKR</span>}
              <CountUp value={s.value} format={(v) => v.toLocaleString('en-PK')} />
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Category lists" className="-mb-px flex gap-5">
            {[
              { key: 'active', label: 'Categories', n: categories.length },
              ...(canManage ? [{ key: 'archive', label: 'Archive', n: archived.length }] : [])
            ].map((t) => {
              const on = (t.key === 'archive') === onArchive;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.key)}
                  className={cn('relative flex items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {t.key === 'archive' && <Archive className="h-3.5 w-3.5" />}
                  {t.label}
                  <span className="min-w-[1.25rem] rounded-full bg-slate-100 px-1.5 text-center text-[11px] tabular-nums text-slate-500 dark:bg-white/5 dark:text-slate-400">{t.n}</span>
                  {on && <motion.span layoutId="category-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search categories" placeholder="Name or code" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {onArchive ? (
          archiveRows.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Archive className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{term ? 'No matching archived categories' : 'The archive is empty'}</p>
              <p className="mt-1 text-xs text-slate-500">Archived categories are closed to claims until you restore them.</p>
            </div>
          ) : (
            <StaggerList key="archive" className="divide-y divide-slate-100 dark:divide-[#1A3125]">
              {archiveRows.map((c) => (
                <StaggerItem key={c._id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <button type="button" onClick={() => setDetail({ category: c, archived: true })} className="min-w-0 flex-1 text-left cursor-pointer">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-slate-500 line-through decoration-slate-300">{c.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">{c.code}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Archived {formatDay(c.archivedAt || c.updatedAt)}
                      {c.archivedByName ? ` by ${c.archivedByName}` : ''}, {c.claimCount || 0} claim{c.claimCount === 1 ? '' : 's'} use it
                    </p>
                  </button>
                  <div className="flex gap-2">
                    <button type="button" className={btn.quiet} onClick={() => setRestoreTarget(c)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </button>
                    <button type="button" className={cn(btn.quiet, 'text-red-700 dark:text-red-300')} onClick={() => setPurgeTarget(c)} disabled={c.claimCount > 0} title={c.claimCount > 0 ? 'Claims use this category, so it stays archived' : undefined}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete forever
                    </button>
                  </div>
                </StaggerItem>
              ))}
            </StaggerList>
          )
        ) : error ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Categories could not be loaded</p>
            <button type="button" onClick={refetch} className={cn(btn.quiet, 'mt-3')}>
              Try again
            </button>
          </div>
        ) : activeRows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Tag className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{term ? 'No matching categories' : 'No categories yet'}</p>
            <p className="mt-1 text-xs text-slate-500">Add categories so employees can claim expenses against them.</p>
          </div>
        ) : (
          <StaggerList key="active" className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
            {activeRows.map((c) => {
              const u = usage[c._id] || {};
              return (
                <StaggerItem key={c._id} className="group flex flex-col rounded-xl border border-slate-200 p-4 transition-colors hover:border-[#00C471]/50 dark:border-[#1A3125]">
                  <button type="button" onClick={() => setDetail({ category: c, archived: false })} className="flex-1 text-left cursor-pointer" aria-label={`Open ${c.name}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{c.code}</p>
                      </div>
                      {c.isActive ? <CategoryPill tone="emerald">Open</CategoryPill> : <CategoryPill tone="slate">Closed</CategoryPill>}
                    </div>
                    {c.description && <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{c.description}</p>}
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-slate-500">Per claim</dt>
                        <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{limitLabel(c.maxLimitPaisa)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Per month</dt>
                        <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{limitLabel(c.monthlyLimitPaisa)}</dd>
                      </div>
                    </dl>
                    {canManage && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="text-slate-500">This month</span>
                          <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {pkr(u.claimedMonth)} <span className="font-normal text-slate-400">({u.claimsMonth || 0})</span>
                          </span>
                        </div>
                        <Progress value={((u.claimedMonth || 0) / maxMonth) * 100} tone="blue" label={`${c.name} claimed this month`} />
                      </div>
                    )}
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#1A3125]">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Receipt className="h-3.5 w-3.5" /> {c.requiresReceipt ? 'Receipt required' : 'Receipt optional'}
                    </span>
                    <Can I="expense.settings" a="ExpenseCategory">
                      <span className="flex gap-1">
                        <button type="button" className={btn.ghost} onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" className={cn(btn.ghost, 'hover:text-red-600')} onClick={() => setArchiveTarget(c)} aria-label={`Archive ${c.name}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </Can>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
      </section>

      <ExpenseCategoryDetailModal
        isOpen={Boolean(detail)}
        onClose={() => setDetail(null)}
        category={detail?.category}
        usage={detail ? usage[detail.category._id] : null}
        isArchived={detail?.archived}
        onEdit={(c) => setEditing(c)}
        onArchive={(c) => setArchiveTarget(c)}
        onRestore={(c) => setRestoreTarget(c)}
        onPurge={(c) => setPurgeTarget(c)}
      />
      <ExpenseCategoryModal isOpen={editing !== undefined} onClose={() => setEditing(undefined)} category={editing || null} />

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => run(archiveCategory, archiveTarget, `${archiveTarget?.name} archived`, setArchiveTarget)}
        title="Archive this category?"
        description="It closes to new claims and leaves the claim form. Existing claims keep it."
        confirmText="Archive"
        isLoading={archiving}
      >
        <Summary category={archiveTarget} />
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={() => run(restoreCategory, restoreTarget, `${restoreTarget?.name} restored`, setRestoreTarget)}
        title="Restore this category?"
        description="It opens for claims again and returns to the claim form."
        confirmText="Restore"
        variant="emerald"
        isLoading={restoring}
      >
        <Summary category={restoreTarget} />
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={Boolean(purgeTarget)}
        onClose={() => setPurgeTarget(null)}
        onConfirm={() => run(purgeCategory, purgeTarget, `${purgeTarget?.name} deleted`, setPurgeTarget)}
        title="Delete this category forever?"
        description="This cannot be undone. Only categories no claim uses can be deleted."
        confirmText="Delete forever"
        variant="danger"
        isLoading={purging}
      >
        <Summary category={purgeTarget} />
      </ConfirmDialog>
    </div>
  );
}
