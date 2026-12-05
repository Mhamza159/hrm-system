/**
 * @file ProjectArchiveModal.jsx
 * @description Confirm archiving a project. Nothing is deleted: tasks, time and history stay,
 * and the backend remembers the current status so a restore brings it back.
 */

import React, { useState } from 'react';
import { Archive, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useArchiveProjectMutation } from '../projectsApi.js';
import { Dialog, Field, btn, textareaCls } from '../../../components/common/kit.jsx';
import { PROJECT_STATUS } from './projectParts.jsx';

export const ProjectArchiveModal = ({ isOpen, onClose, project }) => {
  const [archiveProject, { isLoading }] = useArchiveProjectMutation();
  const [reason, setReason] = useState('');

  const close = () => {
    setReason('');
    onClose();
  };

  const handleArchive = async () => {
    try {
      await archiveProject({ id: project._id, reason: reason.trim() }).unwrap();
      toast.success(`${project.name} archived`);
      close();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not archive the project. Try again.');
    }
  };

  return (
    <Dialog
      open={isOpen && !!project}
      onClose={close}
      busy={isLoading}
      icon={Archive}
      title="Archive project"
      subtitle={project ? `${project.name} · ${project.code}` : ''}
      width="max-w-md"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={close} disabled={isLoading}>Cancel</button>
          <button type="button" className={btn.primary} onClick={handleArchive} disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            Archive project
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          The project leaves active lists and nobody can log time on it. Tasks, time entries and history are kept.
          Restoring it later returns it to <strong>{PROJECT_STATUS[project?.status]?.label || 'its current status'}</strong>.
        </p>
        <Field label="Reason" optional htmlFor="archive-reason">
          <textarea
            id="archive-reason"
            rows={3}
            placeholder="Delivered and signed off, client paused the scope…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={textareaCls}
          />
        </Field>
      </div>
    </Dialog>
  );
};
