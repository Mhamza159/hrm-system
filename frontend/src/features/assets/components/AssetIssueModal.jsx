/**
 * @file AssetIssueModal.jsx
 * @description The holder reports a problem with their equipment: what kind, how bad, and what
 * happens. HR is notified. One report per handover.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle } from 'lucide-react';
import { useReportAssetIssueMutation } from '../assetApi.js';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { AssetTag, ISSUE_TYPES, SEVERITY } from './assetParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

export default function AssetIssueModal({ isOpen, onClose, asset }) {
  const [issueType, setIssueType] = useState('hardware_failure');
  const [severity, setSeverity] = useState('medium');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);
  const [reportIssue, { isLoading }] = useReportAssetIssueMutation();

  useEffect(() => {
    if (!isOpen) return;
    setIssueType(asset?.type === 'software_license' ? 'software_license' : 'hardware_failure');
    setSeverity('medium');
    setDescription('');
    setTouched(false);
  }, [isOpen, asset?._id, asset?.type]);

  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const error = description.trim().length < 5 ? 'Describe what happens (at least 5 characters).' : null;

  const submit = async () => {
    setTouched(true);
    if (error) return;
    try {
      await reportIssue({ id: asset._id, issueType, severity, description: description.trim() }).unwrap();
      toast.success('Problem reported', { description: 'HR has been told and will get back to you.' });
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The problem could not be reported.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={AlertTriangle}
      title="Report a problem"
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
            {isLoading ? 'Sending…' : 'Report problem'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="What kind of problem" htmlFor="issue-type">
          <Select id="issue-type" className={cn(inputCls, 'cursor-pointer')} value={issueType} onChange={(e) => setIssueType(e.target.value)}>
            {Object.entries(ISSUE_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="How bad is it">
          <Choice name="issue-severity" value={severity} onChange={setSeverity} options={Object.entries(SEVERITY).map(([value, s]) => ({ value, label: s.label, description: s.hint }))} />
        </Field>
        <Field label="What happens" htmlFor="issue-desc" error={touched && error} hint="When it started, and what you see.">
          <textarea id="issue-desc" rows={3} maxLength={1000} className={textareaCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Battery drops from 100% to 0 in about an hour since last week" />
        </Field>
        <p className="text-xs text-slate-500 dark:text-slate-400">You can report one problem per handover, so put everything that is wrong in this report.</p>
      </div>
    </Dialog>
  );
}
export { AssetIssueModal };
