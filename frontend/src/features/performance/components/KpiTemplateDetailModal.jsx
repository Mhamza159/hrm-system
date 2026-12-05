/**
 * @file KpiTemplateDetailModal.jsx
 * @description Read-only view of one KPI template in three tabs: overview (weights and KPIs),
 * usage (reviews created and who it covers) and details (who made it and when).
 */

import React, { useState, useEffect } from 'react';
import { Target, Pencil, Users, FileCheck2, Layers } from 'lucide-react';
import { Can } from '../../../components/common/Can.jsx';
import { useGetKpiTemplateByIdQuery, useGetTemplateCoverageQuery } from '../performanceApi.js';
import { Dialog, btn, cardCls } from '../../../components/common/kit.jsx';
import { Donut, StatusPill, timeAgo, fmtDateTime } from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { coverageText, sumWeights, weightSlices, weightState } from './templateKit.jsx';

const TABS = [
  ['overview', 'Overview'],
  ['usage', 'Usage'],
  ['meta', 'Details']
];

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <div className={`${cardCls} p-4`}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
      </p>
      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export const KpiTemplateDetailModal = ({ isOpen, onClose, template: initial, onEdit }) => {
  const [tab, setTab] = useState('overview');
  useEffect(() => {
    if (isOpen) setTab('overview');
  }, [isOpen, initial?._id]);

  // Fresh copy so toggles and edits made while open show up; fall back to the list row
  const { data: res } = useGetKpiTemplateByIdQuery(initial?._id, { skip: !isOpen || !initial?._id });
  const { data: covRes, isLoading: covLoading } = useGetTemplateCoverageQuery(undefined, { skip: !isOpen });
  const template = res?.data || initial;
  if (!template) return null;

  const kpis = template.kpis || [];
  const total = sumWeights(kpis);
  const ws = weightState(total);
  const desigId = template.designationId?._id || template.designationId;
  const row = (covRes?.data?.rows || []).find((r) => String(r.designationId) === String(desigId));
  const cov = template.isActive ? coverageText(row, template) : { status: 'neutral', text: 'Inactive, so not used at launch' };
  const usedAtLaunch = template.isActive && row?.template?._id === template._id;

  const footer = (
    <>
      <button type="button" onClick={onClose} className={btn.quiet}>
        Close
      </button>
      <Can perform="performance.template.manage">
        <button
          type="button"
          onClick={() => {
            onClose();
            onEdit?.(template);
          }}
          className={btn.primary}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit template
        </button>
      </Can>
    </>
  );

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      icon={Target}
      title={template.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <StatusPill status={template.isActive ? 'good' : 'neutral'}>{template.isActive ? 'Active' : 'Inactive'}</StatusPill>
          <span>
            {template.designationId?.title || 'No designation'}
            {template.designationId?.departmentId?.name ? ` · ${template.designationId.departmentId.name}` : ''}
          </span>
        </span>
      }
      width="max-w-4xl"
      height="h-[85vh]"
      footer={footer}
    >
      <div className="space-y-5">
        <div className={tabBarCls} role="tablist" aria-label="Template sections">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tabCls(tab === k)}>
              {l}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-5" role="tabpanel">
            {template.description && <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{template.description}</p>}
            <div className={`${cardCls} p-4`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">How the weight is split</h3>
                <StatusPill status={ws.status}>{ws.text}</StatusPill>
              </div>
              <Donut data={weightSlices(kpis)} format={(v) => `${v}%`} centerValue={`${kpis.length}`} centerLabel={kpis.length === 1 ? 'KPI' : 'KPIs'} />
            </div>
            <div className={`${cardCls} overflow-x-auto`}>
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                    <th className="px-4 py-2.5 font-medium">KPI</th>
                    <th className="px-4 py-2.5 font-medium">Target criteria</th>
                    <th className="px-4 py-2.5 text-right font-medium">Weight</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.map((k, i) => (
                    <tr key={k._id || i} className="border-b border-slate-100 align-top last:border-0 dark:border-[#1A3125]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {i + 1}. {k.title}
                        </p>
                        {k.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{k.description}</p>}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{k.targetCriteria}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-white">{k.weightage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'usage' && (
          <div className="space-y-4" role="tabpanel">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat icon={FileCheck2} label="Reviews created from it" value={(template.usageCount ?? 0).toLocaleString()} hint="Reviews keep their own copy of the KPIs." />
              <Stat icon={Layers} label="Designation" value={template.designationId?.title || '—'} hint={template.designationId?.departmentId?.name || 'No department'} />
              <Stat
                icon={Users}
                label="Employees in this designation"
                value={covLoading ? '…' : row ? row.employeeCount.toLocaleString() : '—'}
                hint={usedAtLaunch ? 'They get these KPIs at the next launch.' : 'They do not get this template at the next launch.'}
              />
            </div>
            <div className={`${cardCls} space-y-2 p-4`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">At the next cycle launch</h3>
                {!covLoading && <StatusPill status={cov.status}>{cov.text}</StatusPill>}
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {!template.isActive
                  ? 'This template is inactive. Turn it on to use it when a cycle launches.'
                  : usedAtLaunch
                    ? `This is the newest active template for ${template.designationId?.title || 'this designation'}, so its ${row.employeeCount} employee${row.employeeCount === 1 ? '' : 's'} will be reviewed against these KPIs.`
                    : row?.template
                      ? `A newer active template, "${row.template.name}", exists for this designation and will be used instead.`
                      : 'This designation is not in the active designation list, so no one is covered by it right now.'}
              </p>
            </div>
          </div>
        )}

        {tab === 'meta' && (
          <dl className={`${cardCls} divide-y divide-slate-100 text-sm dark:divide-[#1A3125]`} role="tabpanel">
            {[
              ['Created by', template.createdBy ? `${template.createdBy.name}${template.createdBy.email ? ` (${template.createdBy.email})` : ''}` : '—'],
              ['Created', template.createdAt ? `${fmtDateTime(template.createdAt)} · ${timeAgo(template.createdAt)}` : '—'],
              ['Last updated', template.updatedAt ? `${fmtDateTime(template.updatedAt)} · ${timeAgo(template.updatedAt)}` : '—'],
              ['Status', template.isActive ? 'Active' : 'Inactive'],
              ['Number of KPIs', String(kpis.length)],
              ['Total weight', `${total}%`]
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:justify-between">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </Dialog>
  );
};
