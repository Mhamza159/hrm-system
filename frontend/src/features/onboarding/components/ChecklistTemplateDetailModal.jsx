/**
 * @file ChecklistTemplateDetailModal.jsx
 * @description Read-only view of a checklist template: summary, category breakdown, a timeline of
 * tasks by due day, the task list, usage and authorship, with edit and duplicate shortcuts.
 *
 * SPECIFICATION:
 * - Module: M18 Onboarding & Offboarding Lifecycle (BUILD-GUIDE Section 21 · Row 18.1)
 */

import React from 'react';
import { Copy, ListChecks, Pencil } from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';
import { Dialog, btn, cardCls } from '../../../components/common/kit.jsx';
import { Chip, tintBtn } from '../../projects/components/projectParts.jsx';
import { Donut } from '../../projects/components/reportKit.jsx';
import { ASSIGNEES, CATEGORIES, CategoryChip, fmtDate } from './lifecycleKit.jsx';
import { OffsetLanes, TypeChip, anchorOf, categoryCounts, dayLabel, describeOffset, spanLabel, useCategoryColors } from './templateParts.jsx';

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {sub && <p className="text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

export const ChecklistTemplateDetailModal = ({ isOpen, onClose, template, onEdit, onDuplicate }) => {
  const colors = useCategoryColors();
  const tpl = template || {};
  const tasks = tpl.tasks || [];
  const mandatory = tasks.filter((t) => t.isMandatory).length;
  const ordered = tasks.map((t, i) => ({ ...t, i })).sort((a, b) => (a.dueDaysOffset || 0) - (b.dueDaysOffset || 0) || a.i - b.i);
  const donut = categoryCounts(tasks).map((r) => ({ name: CATEGORIES[r.category]?.label || r.category, value: r.count, color: colors[r.category] }));

  return (
    <Dialog
      open={isOpen && !!template}
      onClose={onClose}
      icon={ListChecks}
      title={tpl.name || 'Template'}
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          <TypeChip type={tpl.type} />
          <Chip meta={tpl.isActive ? { label: 'Active', tone: 'emerald' } : { label: 'Inactive', tone: 'zinc' }} />
          <span>{tpl.departmentId?.name || 'Company-wide'}</span>
        </span>
      }
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose}>
            Close
          </button>
          <Can perform="onboard.manage">
            {onDuplicate && (
              <button type="button" className={tintBtn.sky} onClick={() => onDuplicate(template)}>
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                className={btn.primary}
                onClick={() => {
                  onClose();
                  onEdit(template);
                }}
              >
                <Pencil className="h-3.5 w-3.5" /> Edit template
              </button>
            )}
          </Can>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Tasks" value={tasks.length} sub={`${mandatory} mandatory, ${tasks.length - mandatory} optional`} />
          <Stat label="Due span" value={spanLabel(tasks)} sub={`Counted from ${anchorOf(tpl.type)}`} />
          <Stat label="Checklists created" value={tpl.usageCount ?? 0} sub={`${tpl.activeUsage ?? 0} still open`} />
          <Stat label="Created" value={fmtDate(tpl.createdAt)} sub={`by ${tpl.createdBy?.name || 'unknown'}${tpl.updatedAt ? `, updated ${fmtDate(tpl.updatedAt)}` : ''}`} />
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section className={`${cardCls} p-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tasks by category</h3>
            <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Which teams carry the work.</p>
            <Donut data={donut} centerLabel="tasks" height={160} />
          </section>
          <section className={`${cardCls} p-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Timeline</h3>
            <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
              Each dot is a task, placed on its due day relative to {anchorOf(tpl.type)}. Hover or focus a dot for details.
            </p>
            <OffsetLanes tasks={tasks} type={tpl.type} />
          </section>
        </div>

        <section className={`${cardCls} overflow-hidden`}>
          <div className="px-4 pb-2 pt-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">All tasks in due order</h3>
          </div>
          {tasks.length === 0 ? (
            <p className="px-4 pb-6 text-sm text-slate-500 dark:text-slate-400">This template has no tasks.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs text-slate-500 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Due</th>
                    <th className="px-4 py-2 font-medium">Task</th>
                    <th className="px-4 py-2 font-medium">Category</th>
                    <th className="px-4 py-2 font-medium">Owner</th>
                    <th className="px-4 py-2 font-medium">Required</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {ordered.map((t) => (
                    <tr key={t.i} className="align-top transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B]">
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{dayLabel(t.dueDaysOffset)}</span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">{describeOffset(t.dueDaysOffset, tpl.type)}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900 dark:text-white">{t.title}</p>
                        {t.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.description}</p>}
                      </td>
                      <td className="px-4 py-2.5">
                        <CategoryChip category={t.category} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-700 dark:text-slate-200">{ASSIGNEES[t.roleAssignee] || t.roleAssignee}</td>
                      <td className="px-4 py-2.5">
                        <Chip meta={t.isMandatory ? { label: 'Mandatory', tone: 'amber' } : { label: 'Optional', tone: 'slate' }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          New checklists copy these tasks when they are created. Editing the template later does not change checklists that already exist.
        </p>
      </div>
    </Dialog>
  );
};
