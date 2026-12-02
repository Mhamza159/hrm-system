/**
 * @file JobArchiveDetailModal.jsx
 * @description An archived opening: what it was, and (for job managers) bring it back as a draft
 * or delete it for good. Deletion is refused while candidates are still in its pipeline.
 */

import React, { useEffect, useState } from 'react';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { fmtDate, salaryRange } from './recruitmentParts.jsx';

export const JobArchiveDetailModal = ({ isOpen, onClose, job, canManage, onRevert, onPermanentDelete, isReverting, isDeleting }) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (isOpen) setConfirmDelete(false);
  }, [isOpen, job?._id]);
  const busy = isReverting || isDeleting;

  return (
    <Dialog
      open={isOpen && Boolean(job)}
      onClose={onClose}
      busy={busy}
      icon={Archive}
      title={job?.title}
      subtitle={`Archived ${fmtDate(job?.updatedAt)} · ${job?.departmentId?.name || ''}`}
      width="max-w-xl"
      footer={
        canManage ? (
          confirmDelete ? (
            <>
              <span className="mr-auto text-xs text-rose-700 dark:text-rose-300">This cannot be undone.</span>
              <button type="button" className={btn.quiet} onClick={() => setConfirmDelete(false)} disabled={busy}>Keep it</button>
              <button type="button" className={btn.danger} onClick={() => onPermanentDelete(job)} disabled={busy}>{isDeleting ? 'Deleting…' : 'Delete for good'}</button>
            </>
          ) : (
            <>
              <button type="button" className={cn(btn.ghost, 'mr-auto text-rose-600 dark:text-rose-300')} onClick={() => setConfirmDelete(true)} disabled={busy}>
                <Trash2 className="h-4 w-4" /> Delete for good
              </button>
              <button type="button" className={btn.primary} onClick={() => onRevert(job)} disabled={busy}>
                <RotateCcw className="h-4 w-4" /> {isReverting ? 'Restoring…' : 'Restore as draft'}
              </button>
            </>
          )
        ) : null
      }
    >
      {job && (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-2 gap-3">
            {[
              ['Designation', job.designationId?.title || '—'],
              ['Type', job.employmentType],
              ['Location', job.location || '—'],
              ['Salary', salaryRange(job) || 'Not set']
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-[#0A110D]">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="mt-0.5 text-[13px] font-semibold text-slate-900 dark:text-white">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{job.description}</p>
          {job.requirements?.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {job.requirements.map((s) => (
                <li key={s} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-[#1A3125] dark:text-slate-200">{s}</li>
              ))}
            </ul>
          )}
          {canManage && <p className="text-xs text-slate-500">Restoring brings it back as a draft; publish it again to take applications.</p>}
        </div>
      )}
    </Dialog>
  );
};

export default JobArchiveDetailModal;
