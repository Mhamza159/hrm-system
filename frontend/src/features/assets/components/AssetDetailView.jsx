/**
 * @file AssetDetailView.jsx
 * @description One asset in full, shared by the detail modal and the detail page: what it is worth
 * now against what it cost, warranty and licence cover, who has it, and tabs for details, the
 * custody history, repairs and reported problems (which policy owners can act on).
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, CircleDot, Wrench } from 'lucide-react';
import { Avatar, CountUp, Progress, btn } from '../../../components/common/kit.jsx';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { AssetStatus, AssetTag, TypeIcon, Pill, CoverPill, CONDITION, HISTORY, ISSUE_STATUS, ISSUE_TYPES, SEVERITY, typeLabel, specLine, day, pkr, personName } from './assetParts.jsx';

const TABS = [
  { key: 'details', label: 'Details' },
  { key: 'history', label: 'Custody history' },
  { key: 'repairs', label: 'Repairs' },
  { key: 'issues', label: 'Problems' }
];

function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {rows
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="mt-0.5 break-words text-[13px] font-medium text-slate-900 dark:text-slate-100">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

export function AssetDetailView({ asset, canManage = false, onResolveIssue, footer }) {
  const reduce = useReducedMotion();
  const [tab, setTab] = useState('details');
  const holder = asset.assignedTo;
  const cost = asset.purchaseCostPaisa || 0;
  const book = asset.bookValuePaisa ?? 0;
  const worthPct = cost ? Math.round((book / cost) * 100) : 0;
  const openIssues = (asset.issues || []).filter((i) => i.status !== 'resolved');
  const handover = [...(asset.history || [])].reverse().find((h) => h.action === 'assigned' && String(h.employeeId?._id || h.employeeId) === String(holder?._id));
  const history = [...(asset.history || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
  const repairs = [...(asset.repairs || [])].reverse();
  const counts = { history: history.length, repairs: repairs.length, issues: (asset.issues || []).length };

  return (
    <div className="space-y-6">
      {/* Identity */}
      <section className="flex flex-wrap items-start gap-4">
        <TypeIcon type={asset.type} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <AssetTag tag={asset.assetTag} />
            <AssetStatus status={asset.status} />
            {openIssues.length > 0 && <Pill meta={{ label: `${openIssues.length} open problem${openIssues.length === 1 ? '' : 's'}`, tone: 'amber' }} />}
          </div>
          <h2 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">{asset.name}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{[typeLabel(asset.type), asset.modelNumber, specLine(asset.specifications)].filter(Boolean).join(', ')}</p>
        </div>
      </section>

      {/* Value, cover, holder */}
      <section className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Worth today</p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            PKR <CountUp value={book / 100} format={(v) => v.toLocaleString('en-PK')} />
          </p>
          {cost > 0 ? (
            <>
              <Progress value={worthPct} className="mt-2" label="Value left" />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {worthPct}% of {pkr(cost)} paid{asset.purchaseDate ? ` on ${day(asset.purchaseDate)}` : ''}
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-slate-500">No purchase cost recorded</p>
          )}
        </div>
        <div className="space-y-2 rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cover</p>
          <p className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300">Warranty</span> <CoverPill date={asset.warrantyExpiresAt} />
          </p>
          <p className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300">Licence</span> <CoverPill date={asset.licenseExpiresAt} />
          </p>
          {asset.vendorName && <p className="text-xs text-slate-500">Bought from {asset.vendorName}</p>}
        </div>
        <div className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
          <p className="text-xs text-slate-500 dark:text-slate-400">{holder ? 'With' : asset.status === 'lost' ? 'Lost by' : 'Location'}</p>
          {holder ? (
            <div className="mt-2 flex items-center gap-3">
              <Avatar name={personName(holder)} src={holder.avatar} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{personName(holder)}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{[holder.employeeCode, holder.departmentId?.name].filter(Boolean).join(', ')}</p>
                {handover && <p className="text-xs text-slate-500">since {day(handover.date)}, {CONDITION[handover.condition]?.toLowerCase() || handover.condition}</p>}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[13px] font-semibold text-slate-900 dark:text-white">
              {{ available: 'In the store, ready to hand over', under_repair: 'At the repair centre', retired: 'Out of service', lost: 'Unaccounted for' }[asset.status] || '—'}
            </p>
          )}
          {asset.disposal?.reason && ['retired', 'lost'].includes(asset.status) && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {day(asset.disposal.at)}: {asset.disposal.reason}
            </p>
          )}
        </div>
      </section>

      {/* Tabs */}
      <div>
        <div role="tablist" aria-label="Asset details" className="flex gap-5 overflow-x-auto border-b border-slate-200 dark:border-[#1A3125]">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.key)}
                className={cn('relative shrink-0 pb-2.5 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
              >
                {t.label}
                {counts[t.key] ? <span className="ml-1.5 text-xs font-normal tabular-nums text-slate-400">{counts[t.key]}</span> : null}
                {on && <motion.span layoutId="asset-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#00C471]" />}
              </button>
            );
          })}
        </div>

        <motion.div key={tab} role="tabpanel" initial={{ opacity: 0, y: reduce ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} transition={springs.snappy} className="pt-4">
          {tab === 'details' && (
            <Facts
              rows={[
                ['Type', typeLabel(asset.type)],
                ['Serial number', <span className="font-mono">{asset.serialNumber}</span>],
                ['Model', asset.modelNumber],
                ['Processor', asset.specifications?.processor],
                ['Memory', asset.specifications?.ramGb ? `${asset.specifications.ramGb} GB` : null],
                ['Storage', asset.specifications?.storageGb ? `${asset.specifications.storageGb} GB` : null],
                ['Operating system', asset.specifications?.os],
                ['Licence key', asset.specifications?.licenseKey ? <span className="font-mono">{asset.specifications.licenseKey}</span> : null],
                ['Supplier', asset.vendorName],
                ['Cost', cost ? pkr(cost) : null],
                ['Bought on', asset.purchaseDate ? day(asset.purchaseDate) : null],
                ['Added to register', day(asset.createdAt)]
              ]}
            />
          )}

          {tab === 'history' &&
            (history.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Nothing recorded yet.</p>
            ) : (
              <ol>
                {history.map((h, i) => (
                  <li key={h._id || i} className="relative flex gap-3 pb-5 last:pb-0">
                    {i < history.length - 1 && <span className="absolute left-[9px] top-6 h-[calc(100%-1.25rem)] w-px bg-slate-200 dark:bg-[#1A3125]" aria-hidden="true" />}
                    <CircleDot className={cn('mt-0.5 h-[19px] w-[19px] shrink-0', { assigned: 'text-blue-500', returned: 'text-teal-500', repair_sent: 'text-amber-500', repair_completed: 'text-[#00C471]', lost: 'text-red-500', retired: 'text-slate-400' }[h.action] || 'text-[#00C471]')} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {HISTORY[h.action] || h.action}
                          {h.employeeId && ['assigned', 'returned', 'lost'].includes(h.action) && <span className="font-normal text-slate-500"> {h.action === 'assigned' ? 'to' : 'from'} {personName(h.employeeId)}</span>}
                        </p>
                        <time className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{day(h.date)}</time>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {[h.performedByName && `by ${h.performedByName}`, ['assigned', 'returned'].includes(h.action) && h.condition && `condition ${CONDITION[h.condition]?.toLowerCase() || h.condition}`].filter(Boolean).join(', ')}
                      </p>
                      {h.notes && <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{h.notes}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ))}

          {tab === 'repairs' &&
            (repairs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Never been repaired.</p>
            ) : (
              <ul className="space-y-3">
                {repairs.map((r) => (
                  <li key={r._id} className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-white">
                        <Wrench className="h-3.5 w-3.5 text-slate-400" /> {r.vendorName}
                      </p>
                      <Pill meta={{ in_progress: { label: 'In repair', tone: 'amber' }, completed: { label: 'Fixed', tone: 'emerald' }, unrepairable: { label: 'Beyond repair', tone: 'red' } }[r.status]} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{r.issueDescription}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Sent {day(r.sentDate)}
                      {r.expectedReturnDate && r.status === 'in_progress' ? `, expected ${day(r.expectedReturnDate)}` : ''}
                      {r.actualReturnDate ? `, back ${day(r.actualReturnDate)}` : ''}
                      {r.repairCostPaisa ? `, ${pkr(r.repairCostPaisa)}` : ''}
                    </p>
                    {r.resolutionNotes && <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{r.resolutionNotes}</p>}
                  </li>
                ))}
              </ul>
            ))}

          {tab === 'issues' &&
            ((asset.issues || []).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No problems reported.</p>
            ) : (
              <ul className="space-y-3">
                {[...asset.issues].reverse().map((iss) => (
                  <li key={iss._id} className="rounded-xl border border-slate-200 p-4 dark:border-[#1A3125]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {ISSUE_TYPES[iss.issueType] || iss.issueType} <span className="font-normal text-slate-500">, {SEVERITY[iss.severity]?.label.toLowerCase()} severity</span>
                      </p>
                      <Pill meta={ISSUE_STATUS[iss.status]} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">“{iss.description}”</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {iss.reportedBy?.name ? `${iss.reportedBy.name}, ` : ''}
                      {day(iss.reportedAt)}
                    </p>
                    {iss.resolutionNotes && (
                      <p className="mt-1.5 flex gap-1.5 rounded-lg bg-emerald-50/60 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-200">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {iss.resolutionNotes}
                        {iss.resolvedByName ? `, ${iss.resolvedByName}` : ''}
                      </p>
                    )}
                    {canManage && iss.status !== 'resolved' && onResolveIssue && (
                      <button type="button" className={cn(btn.quiet, 'mt-3')} onClick={() => onResolveIssue(asset, iss)}>
                        {iss.status === 'open' ? 'Respond' : 'Resolve'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </motion.div>
      </div>
      {footer}
    </div>
  );
}
