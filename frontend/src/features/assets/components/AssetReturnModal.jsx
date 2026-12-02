/**
 * @file AssetReturnModal.jsx
 * @description Take an asset back from its holder into the store, recording the date, the
 * condition it came back in and what was checked.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PackageCheck } from 'lucide-react';
import { useReturnAssetMutation } from '../assetApi.js';
import { Dialog, Field, Choice, Avatar, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { AssetTag, todayIso, personName } from './assetParts.jsx';

export default function AssetReturnModal({ isOpen, onClose, asset }) {
  const [returnDate, setReturnDate] = useState(todayIso());
  const [condition, setCondition] = useState('good');
  const [notes, setNotes] = useState('');
  const [returnAsset, { isLoading }] = useReturnAssetMutation();

  useEffect(() => {
    if (!isOpen) return;
    setReturnDate(todayIso());
    setCondition('good');
    setNotes('');
  }, [isOpen, asset?._id]);

  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const holder = asset.assignedTo || {};
  const badShape = ['damaged', 'unusable'].includes(condition);

  const submit = async () => {
    try {
      await returnAsset({ id: asset._id, returnDate, condition, notes: notes.trim() }).unwrap();
      toast.success(`${asset.name} is back in the store`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The return could not be recorded.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={PackageCheck}
      title="Take back into store"
      subtitle={
        <span className="flex items-center gap-2 pt-1">
          <AssetTag tag={asset.assetTag} /> {asset.name}
        </span>
      }
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading || returnDate > todayIso()}>
            {isLoading ? 'Recording…' : 'Record return'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#0A110D]">
          <Avatar name={personName(holder)} src={holder.avatar} />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{personName(holder)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{[holder.employeeCode, holder.departmentId?.name].filter(Boolean).join(', ') || 'Current holder'}</p>
          </div>
        </div>
        <Field label="Returned on" htmlFor="return-date">
          <input id="return-date" type="date" max={todayIso()} className={inputCls} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
        </Field>
        <Field label="Condition it came back in">
          <Choice
            name="return-condition"
            value={condition}
            onChange={setCondition}
            options={[
              { value: 'good', label: 'Good', description: 'Works as it should' },
              { value: 'fair', label: 'Fair', description: 'Normal wear, scuffs' },
              { value: 'damaged', label: 'Damaged', description: 'Needs a repair' },
              { value: 'unusable', label: 'Unusable', description: 'Beyond repair' }
            ]}
          />
        </Field>
        {badShape && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">After recording the return, send it for repair or retire it so nobody is handed it by mistake.</p>}
        <Field label="Inspection notes" htmlFor="return-notes" optional>
          <textarea id="return-notes" rows={2} maxLength={500} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Returned with charger; minor scratch on lid" />
        </Field>
      </div>
    </Dialog>
  );
}
export { AssetReturnModal };
