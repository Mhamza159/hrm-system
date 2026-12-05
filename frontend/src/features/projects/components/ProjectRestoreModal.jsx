/**
 * @file ProjectRestoreModal.jsx
 * @description Confirm restoring an archived project. The backend puts back the status the
 * project had before it was archived (statusBeforeArchive), or Active when none was kept.
 */

import React, { useState } from 'react';
import { RotateCcw, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useRestoreProjectMutation } from '../projectsApi.js';
import { Dialog, Field, btn, textareaCls } from '../../../components/common/kit.jsx';
import { PROJECT_STATUS } from './projectParts.jsx';

export const ProjectRestoreModal = ({ isOpen, onClose, project }) => {
  const [restoreProject, { isLoading }] = useRestoreProjectMutation();
  const [reason, setReason] = useState('');
  const before = project?.statusBeforeArchive && project.statusBeforeArchive !== 'archived' ? project.statusBeforeArchive : 'active';
  const beforeLabel = PROJECT_STATUS[before]?.label || 'Active';

  const close = () => {
    setReason('');
    onClose();
  };

  const handleRestore = async () => {
    try {
      const res = await restoreProject({ id: project._id, reason: reason.trim() }).unwrap();
      const now = PROJECT_STATUS[res?.data?.status]?.label || beforeLabel;
      toast.success(`${project.name} restored as ${now.toLowerCase()}`);
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not restore the project. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen && !!project}
      onClose={close}
      busy={isLoading}
      icon={RotateCcw}
      title="Restore project"
      subtitle={project ? `${project.name} · ${project.code}` : ''}
      width="max-w-md"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={close} disabled={isLoading}>Cancel</button>
          <button type="button" className={btn.primary} onClick={handleRestore} disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            Restore as {beforeLabel.toLowerCase()}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200">
          The project goes back to <strong>{beforeLabel}</strong>, the status it had before it was archived. Members and the team can log time and work on tasks again.
        </p>
        <Field label="Reason" optional htmlFor="restore-reason">
          <textarea
            id="restore-reason"
            rows={3}
            placeholder="Phase 2 approved, client resumed the scope…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={textareaCls}
          />
        </Field>
      </div>
    </Dialog>
  );
};
