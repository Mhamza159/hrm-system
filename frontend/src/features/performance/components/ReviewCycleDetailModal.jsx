/**
 * @file ReviewCycleDetailModal.jsx
 * @description Read-only view of one appraisal cycle: overview (fields, timeline, stage funnel),
 * department scope and lifecycle activity. Close / reopen and the progress page sit in the footer.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Building2, CalendarRange, History, Lock, RotateCcw, Star } from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';
import { Dialog, btn, cardCls } from '../../../components/common/kit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { fmtDateTime } from '../../projects/components/reportKit.jsx';
import { CycleStatusChip, CycleTimeline, StageFunnel, fmtDate, fmtRating, periodLabel } from './cycleKit.jsx';

const TABS = [
  ['overview', 'Overview', CalendarRange],
  ['departments', 'Departments', Building2],
  ['activity', 'Activity', History]
];

function Row({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-start sm:gap-4">
      <dt className="w-44 shrink-0 text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 text-sm text-slate-900 dark:text-slate-100">{children}</dd>
    </div>
  );
}

export const ReviewCycleDetailModal = ({ isOpen, onClose, cycle, onStatusToggle }) => {
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  useEffect(() => {
    if (isOpen) setTab('overview');
  }, [isOpen]);

  const c = cycle || {};
  const stats = c.stats || {};
  const depts = c.departmentIds || [];

  const footer = (
    <>
      <button type="button" className={btn.quiet} onClick={onClose}>
        Close
      </button>
      <Can perform="performance.cycle.manage">
        {(c.status === 'Active' || c.status === 'Closed') && onStatusToggle && (
          <button
            type="button"
            className={c.status === 'Active' ? tintBtn.rose : tintBtn.emerald}
            onClick={() => {
              onClose();
              onStatusToggle(c);
            }}
          >
            {c.status === 'Active' ? <Lock className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
            {c.status === 'Active' ? 'Close cycle' : 'Reopen cycle'}
          </button>
        )}
        {c.status !== 'Draft' && (
          <button
            type="button"
            className={btn.primary}
            onClick={() => {
              onClose();
              navigate(`/performance/cycles/${c._id}/progress`);
            }}
          >
            <BarChart3 className="h-3.5 w-3.5" /> View progress
          </button>
        )}
      </Can>
    </>
  );

  return (
    <Dialog
      open={Boolean(isOpen && cycle)}
      onClose={onClose}
      icon={CalendarRange}
      title={c.title || 'Cycle'}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <CycleStatusChip status={c.status} /> {periodLabel(c)}
        </span>
      }
      width="max-w-4xl"
      height="h-[85vh]"
      footer={footer}
    >
      <div className="space-y-5">
        <div className={tabBarCls} role="tablist">
          {TABS.map(([key, label, Icon]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tabCls(tab === key)} onClick={() => setTab(key)}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
              {key === 'departments' && <span className="tabular-nums opacity-80">{depts.length || 'All'}</span>}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-5">
            <div className={`${cardCls} p-4`}>
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Timeline</h3>
              <CycleTimeline {...c} />
            </div>
            <div className={`${cardCls} p-4`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Where the reviews stand</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{stats.total || 0}</span> reviews
                </span>
              </div>
              <StageFunnel stats={stats} total={stats.total} />
            </div>
            <dl className={`${cardCls} divide-y divide-slate-100 px-4 py-1 dark:divide-[#1A3125]`}>
              <Row label="Title">{c.title}</Row>
              <Row label="Description">{c.description ? <span className="whitespace-pre-line">{c.description}</span> : <span className="text-slate-400">No description</span>}</Row>
              <Row label="Period">
                {periodLabel(c)} <span className="text-slate-500 dark:text-slate-400">({c.periodType === 'annual' ? 'annual' : 'quarterly'})</span>
              </Row>
              <Row label="Status">
                <CycleStatusChip status={c.status} />
              </Row>
              <Row label="Runs">
                {fmtDate(c.startDate)} to {fmtDate(c.endDate)}
              </Row>
              <Row label="Self-review deadline">{fmtDate(c.selfReviewDeadline)}</Row>
              <Row label="Manager review deadline">{fmtDate(c.managerReviewDeadline)}</Row>
              <Row label="Average final rating">
                {stats.avgFinalRating != null ? (
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                    <span className="font-semibold tabular-nums">{fmtRating(stats.avgFinalRating)}</span> / 5 from {stats.finalized || 0} finalized
                  </span>
                ) : (
                  <span className="text-slate-400">No finalized reviews yet</span>
                )}
              </Row>
            </dl>
          </div>
        )}

        {tab === 'departments' && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {depts.length
                ? `Only employees in these ${depts.length} departments get a review in this cycle.`
                : 'This cycle covers all departments: every eligible employee in the company gets a review.'}
            </p>
            {depts.length > 0 && (
              <ul className="grid gap-2 sm:grid-cols-2">
                {depts.map((d) => (
                  <li key={d._id || d} className={`${cardCls} flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100`}>
                    <Building2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    {d.name || 'Department'}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'activity' && (
          <ol className="relative space-y-4 border-s border-slate-200 ps-5 dark:border-[#1A3125]">
            {[
              ['Created', c.createdAt, c.createdBy?.name ? `by ${c.createdBy.name}` : null],
              ['Launched', c.launchedAt, c.launchedAt ? 'Reviews were created and employees notified' : 'Not launched yet'],
              ['Closed', c.closedAt, c.closedAt ? (c.status === 'Active' ? 'Closed once, then reopened' : 'Submissions locked') : 'Not closed'],
              ['Last updated', c.updatedAt, null]
            ].map(([label, when, note]) => (
              <li key={label} className="relative">
                <span className={`absolute -start-[1.6rem] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#111D17] ${when ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-slate-600'}`} aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {when ? fmtDateTime(when) : '—'}
                  {note && ` · ${note}`}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Dialog>
  );
};
