/**
 * @file AssetRepairModal.jsx
 * @description Send an asset for repair (what is wrong, where, estimate, expected back), and
 * close a repair (fixed or beyond repair, final cost, what was done). A device being repaired
 * stays recorded against its holder and goes back to them when fixed.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Wrench } from 'lucide-react';
import { useSendAssetForRepairMutation, useUpdateAssetRepairMutation } from '../assetApi.js';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { AssetTag, todayIso, pkr, day, personName } from './assetParts.jsx';

const pkrIn = (v) => Math.round((parseFloat(v) || 0) * 100);

export default function AssetRepairModal({ isOpen, onClose, asset, issue }) {
  const [issueDescription, setIssueDescription] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [repairCostPkr, setRepairCostPkr] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [touched, setTouched] = useState(false);
  const [sendAssetForRepair, { isLoading }] = useSendAssetForRepairMutation();

  useEffect(() => {
    if (!isOpen) return;
    setIssueDescription(issue ? issue.description : '');
    setVendorName('');
    setRepairCostPkr('');
    setExpectedReturnDate('');
    setTouched(false);
  }, [isOpen, asset?._id, issue]);

  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const errors = {
    issue: issueDescription.trim().length < 3 ? 'Say what is wrong.' : null,
    vendor: vendorName.trim().length < 2 ? 'Say who is repairing it.' : null,
    back: expectedReturnDate && expectedReturnDate < todayIso() ? 'The expected return cannot be in the past.' : null
  };

  const submit = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    try {
      await sendAssetForRepair({ id: asset._id, issueDescription: issueDescription.trim(), vendorName: vendorName.trim(), repairCostPaisa: pkrIn(repairCostPkr), expectedReturnDate: expectedReturnDate || null }).unwrap();
      toast.success(`${asset.name} sent to ${vendorName.trim()}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The repair could not be recorded.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Wrench}
      title="Send for repair"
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
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading}>
            {isLoading ? 'Sending…' : 'Send for repair'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {asset.status === 'assigned' && <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">It stays recorded against {personName(asset.assignedTo)} and goes back to them when the repair is done.</p>}
        <Field label="What is wrong" htmlFor="repair-issue" error={touched && errors.issue}>
          <textarea id="repair-issue" rows={2} maxLength={500} className={textareaCls} value={issueDescription} onChange={(e) => setIssueDescription(e.target.value)} placeholder="e.g. Screen flickers; hinge loose" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Repaired by" htmlFor="repair-vendor" error={touched && errors.vendor}>
            <input id="repair-vendor" className={inputCls} value={vendorName} maxLength={100} onChange={(e) => setVendorName(e.target.value)} placeholder="Lenovo service centre" />
          </Field>
          <Field label="Estimate" htmlFor="repair-cost" optional>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input id="repair-cost" type="number" min="0" step="100" className={cn(inputCls, 'pl-12 tabular-nums')} value={repairCostPkr} onChange={(e) => setRepairCostPkr(e.target.value)} placeholder="0" />
            </div>
          </Field>
          <Field label="Expected back" htmlFor="repair-back" optional error={touched && errors.back}>
            <input id="repair-back" type="date" min={todayIso()} className={inputCls} value={expectedReturnDate} onChange={(e) => setExpectedReturnDate(e.target.value)} />
          </Field>
        </div>
      </div>
    </Dialog>
  );
}

/** Close the open repair: fixed (back to holder or store) or beyond repair (retired). */
export function CompleteRepairModal({ isOpen, onClose, asset }) {
  const repair = asset?.repairs?.slice().reverse().find((r) => r.status === 'in_progress');
  const [outcome, setOutcome] = useState('completed');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [returned, setReturned] = useState(todayIso());
  const [update, { isLoading }] = useUpdateAssetRepairMutation();

  useEffect(() => {
    if (!isOpen) return;
    setOutcome('completed');
    setCost(repair?.repairCostPaisa ? String(repair.repairCostPaisa / 100) : '');
    setNotes('');
    setReturned(todayIso());
  }, [isOpen, asset?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const fixed = outcome === 'completed';
  const notesOk = notes.trim().length >= 3;

  const submit = async () => {
    if (!notesOk) return;
    try {
      await update({ id: asset._id, repairId: repair?._id || 'latest', status: outcome, actualReturnDate: returned, finalCostPaisa: pkrIn(cost), resolutionNotes: notes.trim() }).unwrap();
      toast.success(fixed ? `${asset.name} is back from repair` : `${asset.name} retired as beyond repair`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The repair could not be closed.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Wrench}
      title="Close the repair"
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
          <button type="button" className={fixed ? btn.primary : btn.danger} onClick={submit} disabled={isLoading || !notesOk}>
            {isLoading ? 'Saving…' : fixed ? 'Mark as fixed' : 'Retire as beyond repair'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {repair && (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            Sent to <b className="text-slate-900 dark:text-white">{repair.vendorName}</b> on {day(repair.sentDate)}: {repair.issueDescription}
            {repair.repairCostPaisa ? `, estimate ${pkr(repair.repairCostPaisa)}` : ''}.
          </p>
        )}
        <Field label="Outcome">
          <Choice
            name="repair-outcome"
            value={outcome}
            onChange={setOutcome}
            options={[
              { value: 'completed', label: 'Fixed', description: asset.assignedTo ? `Goes back to ${personName(asset.assignedTo)}` : 'Goes back to the store' },
              { value: 'unrepairable', label: 'Beyond repair', description: 'The asset is retired' }
            ]}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Final cost" htmlFor="repair-final" optional>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
              <input id="repair-final" type="number" min="0" step="100" className={cn(inputCls, 'pl-12 tabular-nums')} value={cost} onChange={(e) => setCost(e.target.value)} />
            </div>
          </Field>
          <Field label="Back on" htmlFor="repair-returned">
            <input id="repair-returned" type="date" max={todayIso()} className={inputCls} value={returned} onChange={(e) => setReturned(e.target.value)} />
          </Field>
        </div>
        <Field label="What was done" htmlFor="repair-notes" hint="Kept in the asset's history.">
          <textarea id="repair-notes" rows={2} maxLength={500} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={fixed ? 'e.g. Screen panel replaced under warranty' : 'e.g. Motherboard failure, not economical to fix'} />
        </Field>
      </div>
    </Dialog>
  );
}

export { AssetRepairModal };
