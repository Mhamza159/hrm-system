/**
 * @file AssetActionModals.jsx
 * @description Smaller asset actions: take out of service (retire or lost), bring back into
 * service, and acknowledge or resolve a problem an employee reported.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Archive, CheckCircle2, RotateCcw } from 'lucide-react';
import { useDisposeAssetMutation, useReinstateAssetMutation, useResolveAssetIssueMutation } from '../assetApi.js';
import { Dialog, Field, Choice, btn, textareaCls } from '../../../components/common/kit.jsx';
import { AssetTag, ISSUE_TYPES, SEVERITY, day, personName } from './assetParts.jsx';

const Sub = ({ asset }) => (
  <span className="flex items-center gap-2 pt-1">
    <AssetTag tag={asset.assetTag} /> {asset.name}
  </span>
);

/** Retire (end of life) or mark lost. A lost asset is released from whoever had it. */
export function DisposeModal({ isOpen, onClose, asset }) {
  const [status, setStatus] = useState('retired');
  const [reason, setReason] = useState('');
  const [dispose, { isLoading }] = useDisposeAssetMutation();
  useEffect(() => {
    if (!isOpen) return;
    setStatus(asset?.status === 'assigned' ? 'lost' : 'retired');
    setReason('');
  }, [isOpen, asset?._id, asset?.status]);
  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const held = asset.status === 'assigned';
  const ok = reason.trim().length >= 3;

  const submit = async () => {
    try {
      await dispose({ id: asset._id, status, reason: reason.trim() }).unwrap();
      toast.success(status === 'lost' ? `${asset.name} marked lost` : `${asset.name} retired`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be taken out of service.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={Archive}
      title="Take out of service"
      subtitle={<Sub asset={asset} />}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.danger} onClick={submit} disabled={isLoading || !ok}>
            {isLoading ? 'Saving…' : status === 'lost' ? 'Mark lost' : 'Retire'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <Choice
          name="dispose-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'retired', label: 'Retired', description: held ? 'Take it back from the holder first' : 'End of life, disposed or donated', disabled: held },
            { value: 'lost', label: 'Lost or stolen', description: held ? `Released from ${personName(asset.assignedTo)} and recorded against them` : 'It cannot be found' }
          ]}
        />
        <Field label="Why" htmlFor="dispose-reason" hint="Kept in the asset's history.">
          <textarea id="dispose-reason" rows={2} maxLength={500} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={status === 'lost' ? 'e.g. Stolen from car on 12 Nov, police report filed' : 'e.g. Five years old, battery and hinge worn out'} />
        </Field>
        <p className="text-xs text-slate-500 dark:text-slate-400">It stays in the register and can be brought back into service later.</p>
      </div>
    </Dialog>
  );
}

/** A retired or lost asset back in service: found, or refurbished. */
export function ReinstateModal({ isOpen, onClose, asset }) {
  const [notes, setNotes] = useState('');
  const [reinstate, { isLoading }] = useReinstateAssetMutation();
  useEffect(() => {
    if (isOpen) setNotes('');
  }, [isOpen]);
  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const submit = async () => {
    try {
      await reinstate({ id: asset._id, notes: notes.trim() || undefined }).unwrap();
      toast.success(`${asset.name} is back in the store`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be brought back.');
    }
  };
  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={RotateCcw}
      title="Bring back into service"
      subtitle={<Sub asset={asset} />}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading}>
            {isLoading ? 'Saving…' : 'Put back in store'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {asset.disposal?.reason && (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            {asset.status === 'lost' ? 'Marked lost' : 'Retired'} {day(asset.disposal.at)}: {asset.disposal.reason}
          </p>
        )}
        <Field label="What happened" htmlFor="reinstate-notes" optional>
          <textarea id="reinstate-notes" rows={2} maxLength={500} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Found in the meeting room store" />
        </Field>
      </div>
    </Dialog>
  );
}

/** HR acknowledges a reported problem, or resolves it with what was done. */
export function ResolveIssueModal({ isOpen, onClose, asset, issue, onSendForRepair }) {
  const [status, setStatus] = useState('resolved');
  const [notes, setNotes] = useState('');
  const [resolve, { isLoading }] = useResolveAssetIssueMutation();
  useEffect(() => {
    if (!isOpen) return;
    setStatus(issue?.status === 'open' ? 'in_review' : 'resolved');
    setNotes('');
  }, [isOpen, issue?._id, issue?.status]);
  if (!asset || !issue) return <Dialog open={false} onClose={onClose} />;
  const ok = status === 'in_review' || notes.trim().length >= 3;

  const submit = async () => {
    try {
      await resolve({ id: asset._id, issueId: issue._id, status, resolutionNotes: notes.trim() }).unwrap();
      toast.success(status === 'resolved' ? 'Issue resolved; the employee has been told' : 'Marked as being looked at');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The issue could not be updated.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={CheckCircle2}
      title="Reported problem"
      subtitle={<Sub asset={asset} />}
      footer={
        <>
          {onSendForRepair && asset.status !== 'under_repair' && (
            <button
              type="button"
              className={`${btn.quiet} mr-auto`}
              onClick={() => {
                onClose();
                onSendForRepair(asset, issue);
              }}
            >
              Send for repair instead
            </button>
          )}
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading || !ok}>
            {isLoading ? 'Saving…' : status === 'resolved' ? 'Resolve' : 'Mark as being looked at'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-[#0A110D]">
          <p className="font-semibold text-slate-900 dark:text-white">
            {ISSUE_TYPES[issue.issueType] || issue.issueType}, {SEVERITY[issue.severity]?.label.toLowerCase()} severity
          </p>
          <p className="mt-1 text-slate-600 dark:text-slate-300">“{issue.description}”</p>
          <p className="mt-1 text-slate-500">
            Reported by {issue.reportedBy?.name || 'the holder'} on {day(issue.reportedAt)}
          </p>
        </section>
        <Choice
          name="issue-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'in_review', label: 'Looking into it', description: 'Let the employee know it is being handled', disabled: issue.status === 'in_review' },
            { value: 'resolved', label: 'Resolved', description: 'Say what was done' }
          ]}
        />
        <Field label={status === 'resolved' ? 'What was done' : 'Note'} htmlFor="issue-notes" optional={status === 'in_review'} hint="The employee sees this.">
          <textarea id="issue-notes" rows={2} maxLength={500} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={status === 'resolved' ? 'e.g. Battery replaced under warranty' : 'e.g. Spare laptop ready while we check'} />
        </Field>
      </div>
    </Dialog>
  );
}
