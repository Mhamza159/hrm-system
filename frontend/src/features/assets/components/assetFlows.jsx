/**
 * @file assetFlows.jsx
 * @description One place that opens every asset action (edit, hand over, take back, repair, close
 * repair, retire / lost, bring back, resolve or report a problem), and the action bar that only
 * offers what the viewer's permissions and the asset's state allow.
 *   asset.assign → hand over, take back
 *   asset.manage → edit, repair, close repair, retire / lost, bring back, resolve problems
 *   holder       → report a problem (once per handover)
 */

import React, { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Archive, Pencil, RotateCcw, UserCheck, Undo2, Wrench } from 'lucide-react';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { useDeleteAssetMutation } from '../assetApi.js';
import { cn } from '../../../lib/utils.js';
import AssetFormModal from './AssetFormModal.jsx';
import AssetAssignModal from './AssetAssignModal.jsx';
import AssetReturnModal from './AssetReturnModal.jsx';
import AssetRepairModal, { CompleteRepairModal } from './AssetRepairModal.jsx';
import AssetIssueModal from './AssetIssueModal.jsx';
import { DisposeModal, ReinstateModal, ResolveIssueModal } from './AssetActionModals.jsx';

export function useAssetPerms() {
  const { can } = usePermission();
  return { canCreate: can('asset.create', 'Asset'), canAssign: can('asset.assign', 'Asset'), canManage: can('asset.manage', 'Asset') };
}

/** Move an asset to the archive (hidden from the register; restorable). */
function ArchiveConfirm({ isOpen, onClose, asset }) {
  const [archive, { isLoading }] = useDeleteAssetMutation();
  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const submit = async () => {
    try {
      await archive(asset._id).unwrap();
      toast.success(`${asset.name} moved to the archive`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be archived.');
    }
  };
  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Archive}
      title="Move to the archive?"
      subtitle={`${asset.assetTag}, ${asset.name}`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.danger} onClick={submit} disabled={isLoading}>
            {isLoading ? 'Archiving…' : 'Archive'}
          </button>
        </>
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">It leaves the register and cannot be handed over. Its history is kept, and you can restore it from the Archive tab.</p>
    </Dialog>
  );
}

export function useAssetFlows() {
  const [flow, setFlow] = useState(null);
  const open = (kind, asset, extra) => setFlow({ kind, asset, extra });
  const close = () => setFlow(null);
  const is = (k) => flow?.kind === k;
  const a = flow?.asset || null;
  const element = (
    <>
      <AssetFormModal isOpen={is('edit') || is('new')} onClose={close} asset={is('edit') ? a : null} />
      <AssetAssignModal isOpen={is('assign')} onClose={close} asset={a} />
      <AssetReturnModal isOpen={is('return')} onClose={close} asset={a} />
      <AssetRepairModal isOpen={is('repair')} onClose={close} asset={a} issue={is('repair') ? flow.extra : null} />
      <CompleteRepairModal isOpen={is('completeRepair')} onClose={close} asset={a} />
      <DisposeModal isOpen={is('dispose')} onClose={close} asset={a} />
      <ReinstateModal isOpen={is('reinstate')} onClose={close} asset={a} />
      <AssetIssueModal isOpen={is('report')} onClose={close} asset={a} />
      <ArchiveConfirm isOpen={is('archive')} onClose={close} asset={a} />
      <ResolveIssueModal isOpen={is('resolve')} onClose={close} asset={a} issue={is('resolve') ? flow.extra : null} onSendForRepair={(asset, issue) => open('repair', asset, issue)} />
    </>
  );
  return { open, close, element };
}

/** Buttons for what can be done to this asset now, given the viewer's permissions. */
export function AssetActions({ asset, open, perms, isHolder = false, compact = false, className }) {
  if (!asset || asset.isDeleted) return null;
  const s = asset.status;
  const cls = compact ? btn.ghost : btn.quiet;
  const items = [
    perms.canAssign && s === 'available' && { key: 'assign', label: 'Hand over', icon: UserCheck, primary: true },
    perms.canAssign && s === 'assigned' && { key: 'return', label: 'Take back', icon: Undo2 },
    perms.canManage && ['available', 'assigned'].includes(s) && { key: 'repair', label: 'Send for repair', icon: Wrench },
    perms.canManage && s === 'under_repair' && { key: 'completeRepair', label: 'Close repair', icon: Wrench, primary: true },
    perms.canManage && ['available', 'assigned'].includes(s) && { key: 'dispose', label: s === 'assigned' ? 'Mark lost' : 'Retire', icon: Archive },
    perms.canManage && ['retired', 'lost'].includes(s) && { key: 'reinstate', label: 'Bring back', icon: RotateCcw, primary: true },
    perms.canManage && { key: 'edit', label: 'Edit', icon: Pencil },
    // Archiving hides it from the register; nobody may be holding it and no repair may be open
    perms.canManage && ['available', 'retired', 'lost'].includes(s) && { key: 'archive', label: 'Archive', icon: Archive },
    isHolder && s === 'assigned' && !asset.hasReportedIssueInCycle && { key: 'report', label: 'Report a problem', icon: AlertTriangle, primary: true }
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {items.map(({ key, label, icon: Icon, primary }) => (
        <button key={key} type="button" className={primary && !compact ? btn.primary : cls} onClick={() => open(key, asset)}>
          <Icon className="h-3.5 w-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}
