/**
 * @file AssetArchiveDetailModal.jsx
 * @description An archived asset: restore it to the store, or delete it for good (confirmed twice;
 * refused while anyone still holds it).
 */

import React, { useEffect, useState } from 'react';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { AssetTag, TypeIcon, typeLabel, day, pkr, personName } from './assetParts.jsx';

export default function AssetArchiveDetailModal({ isOpen, onClose, asset, onRevert, onPermanentDelete, busy }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (isOpen) setConfirm(false);
  }, [isOpen, asset?._id]);
  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const held = asset.status === 'assigned' || Boolean(asset.assignedTo);

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={busy}
      icon={Archive}
      title="Archived asset"
      subtitle={<AssetTag tag={asset.assetTag} className="mt-1" />}
      footer={
        confirm ? (
          <>
            <span className="mr-auto text-xs font-semibold text-red-700 dark:text-red-300">Delete {asset.assetTag} and all its history for good?</span>
            <button type="button" className={btn.quiet} onClick={() => setConfirm(false)} disabled={busy}>
              Keep it
            </button>
            <button type="button" className={btn.danger} onClick={() => onPermanentDelete(asset)} disabled={busy}>
              <Trash2 className="h-3.5 w-3.5" /> Delete for good
            </button>
          </>
        ) : (
          <>
            <button type="button" className={`${btn.quiet} mr-auto text-red-700 dark:text-red-300`} onClick={() => setConfirm(true)} disabled={held} title={held ? 'Someone still holds it' : undefined}>
              <Trash2 className="h-3.5 w-3.5" /> Delete for good
            </button>
            <button type="button" className={btn.primary} onClick={() => onRevert(asset)} disabled={busy}>
              <RotateCcw className="h-3.5 w-3.5" /> Restore to store
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <TypeIcon type={asset.type} size="lg" />
          <div>
            <p className="text-base font-bold text-slate-900 dark:text-white">{asset.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{[typeLabel(asset.type), asset.modelNumber].filter(Boolean).join(', ')}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 text-[13px]">
          {[
            ['Serial number', <span className="font-mono">{asset.serialNumber}</span>],
            ['Cost', asset.purchaseCostPaisa ? pkr(asset.purchaseCostPaisa) : '—'],
            ['Archived', day(asset.updatedAt)],
            ['History entries', (asset.history || []).length]
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
              <dd className="font-medium text-slate-900 dark:text-white">{v}</dd>
            </div>
          ))}
        </dl>
        {held && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{personName(asset.assignedTo)} still holds it, so it cannot be deleted. Restore it and take it back first.</p>}
        <p className="text-xs text-slate-500 dark:text-slate-400">Restoring puts it back in the store as available. Deleting removes the asset and its full history and cannot be undone.</p>
      </div>
    </Dialog>
  );
}
export { AssetArchiveDetailModal };
