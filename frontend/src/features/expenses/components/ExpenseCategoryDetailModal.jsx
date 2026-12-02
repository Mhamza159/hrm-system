/**
 * @file ExpenseCategoryDetailModal.jsx
 * @description One category: its rules, how it is used this month and this year, and the actions
 * the policy owner can take (edit, archive; or restore and delete forever from the archive).
 */

import React from 'react';
import { Pencil, RotateCcw, Tag, Trash2 } from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { CategoryPill, pkr, formatDateTime } from './expenseUi.jsx';

export default function ExpenseCategoryDetailModal({ isOpen, onClose, category, usage, isArchived = false, onEdit, onArchive, onRestore, onPurge }) {
  if (!category) return <Dialog open={false} onClose={onClose} />;
  const u = usage || {};
  const claimCount = category.claimCount || 0;
  const cannotPurge = isArchived && claimCount > 0;
  const approvalRate = u.claimsYear ? Math.round(((u.claimsYear - (u.rejectedYear || 0)) / u.claimsYear) * 100) : null;
  const then = (fn) => () => {
    onClose();
    fn?.(category);
  };

  const figures = isArchived
    ? [
        ['Claims that use it', claimCount],
        ['Limit per claim', category.maxLimitPaisa ? pkr(category.maxLimitPaisa) : 'No limit']
      ]
    : [
        ['Claimed this month', pkr(u.claimedMonth), `${u.claimsMonth || 0} claims`],
        ['Claimed this year', pkr(u.claimedYear), `${u.claimsYear || 0} claims by ${u.claimants || 0} people`],
        ['Approved this year', pkr(u.approvedYear), approvalRate !== null ? `${approvalRate}% of claims approved` : 'No claims yet'],
        ['Largest claim', u.largest ? pkr(u.largest) : '—', category.maxLimitPaisa ? `limit ${pkr(category.maxLimitPaisa)}` : 'no limit']
      ];

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      icon={Tag}
      title={category.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2 pt-1">
          <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">{category.code}</span>
          {isArchived ? <CategoryPill tone="rose">Archived</CategoryPill> : category.isActive ? <CategoryPill tone="emerald">Open for claims</CategoryPill> : <CategoryPill tone="slate">Closed for claims</CategoryPill>}
          <CategoryPill tone={category.requiresReceipt ? 'teal' : 'slate'}>{category.requiresReceipt ? 'Receipt required' : 'Receipt optional'}</CategoryPill>
        </span>
      }
      footer={
        <Can I="expense.settings" a="ExpenseCategory">
          {isArchived ? (
            <>
              <button type="button" className={cn(btn.quiet, 'mr-auto text-red-700 dark:text-red-300')} onClick={then(onPurge)} disabled={cannotPurge} title={cannotPurge ? 'Claims use this category, so it stays archived' : undefined}>
                <Trash2 className="h-3.5 w-3.5" /> Delete forever
              </button>
              <button type="button" className={btn.primary} onClick={then(onRestore)}>
                <RotateCcw className="h-3.5 w-3.5" /> Restore
              </button>
            </>
          ) : (
            <>
              <button type="button" className={cn(btn.quiet, 'mr-auto text-red-700 dark:text-red-300')} onClick={then(onArchive)}>
                <Trash2 className="h-3.5 w-3.5" /> Archive
              </button>
              <button type="button" className={btn.primary} onClick={then(onEdit)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            </>
          )}
        </Can>
      }
    >
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-3">
          {figures.map(([k, v, sub]) => (
            <div key={k} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
              <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
              <dd className="mt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">{v}</dd>
              {sub && <dd className="text-xs text-slate-500 dark:text-slate-400">{sub}</dd>}
            </div>
          ))}
        </dl>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Limit per claim</dt>
            <dd className="font-medium text-slate-900 dark:text-white">{category.maxLimitPaisa ? pkr(category.maxLimitPaisa) : 'No limit'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Limit per employee per month</dt>
            <dd className="font-medium text-slate-900 dark:text-white">{category.monthlyLimitPaisa ? pkr(category.monthlyLimitPaisa) : 'No limit'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-slate-500 dark:text-slate-400">Guidance for employees</dt>
            <dd className="text-slate-800 dark:text-slate-200">{category.description || <span className="text-slate-400">None given</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Created</dt>
            <dd className="text-slate-700 dark:text-slate-300">{formatDateTime(category.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{isArchived ? 'Archived' : 'Last changed'}</dt>
            <dd className="text-slate-700 dark:text-slate-300">
              {formatDateTime(isArchived ? category.archivedAt || category.updatedAt : category.updatedAt)}
              {isArchived && category.archivedByName ? ` by ${category.archivedByName}` : ''}
            </dd>
          </div>
        </dl>

        {cannotPurge && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{claimCount} claim{claimCount === 1 ? '' : 's'} use this category, so it stays archived to keep their history intact.</p>}
      </div>
    </Dialog>
  );
}
