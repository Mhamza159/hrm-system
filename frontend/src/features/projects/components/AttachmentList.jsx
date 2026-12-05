/**
 * @file AttachmentList.jsx
 * @description Files attached to a team, project, task or subtask, with versions.
 * Files are private: open/download go through the authenticated file endpoint (blob URLs).
 */

import React, { useState } from 'react';
import { UploadCloud, Eye, Download, Trash2, Search, History, Clock, Paperclip, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { useGetAttachmentsQuery, useDeleteAttachmentMutation } from '../attachmentsApi.js';
import AttachmentUploadModal from './AttachmentUploadModal.jsx';
import AttachmentPreviewModal, { fileIcon, formatBytes, useAttachmentFile } from './AttachmentPreviewModal.jsx';
import { useProjectAccess } from './projectParts.jsx';
import { Dialog, btn, inputCls } from '../../../components/common/kit.jsx';

const iconBtn =
  'grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-[#1A3125] dark:hover:text-emerald-400 cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40';

export default function AttachmentList({ entityType = 'Project', entityId, title = 'Files', compact = false }) {
  const access = useProjectAccess();
  // Callers pass 'team' or 'Team'; the access rules key on the model name
  const modelType = entityType.charAt(0).toUpperCase() + entityType.slice(1);
  const [search, setSearch] = useState('');
  const [upload, setUpload] = useState(null); // { mode, attachment }
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const { busyId, open, download } = useAttachmentFile();

  const { data, isLoading } = useGetAttachmentsQuery({ entityType, entityId, search }, { skip: !entityId });
  const [deleteAttachment, { isLoading: isDeleting }] = useDeleteAttachmentMutation();
  const attachments = data?.data || [];

  const handleDelete = async () => {
    const att = confirmDelete;
    try {
      await deleteAttachment(att._id).unwrap();
      toast.success(`Deleted ${att.fileName}`);
      setConfirmDelete(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the file. Try again.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
            <Paperclip className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {attachments.length} file{attachments.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(attachments.length > 3 || search) && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search files" aria-label="Search files" className={`${inputCls} h-9 w-44 pl-8 text-xs`} />
            </div>
          )}
          {access.canUpload && (
            <button type="button" onClick={() => setUpload({ mode: 'new' })} className={btn.primary}>
              <UploadCloud className="h-3.5 w-3.5" />
              Upload file
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#111D17]">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading files…
          </div>
        ) : attachments.length === 0 ? (
          <div className={`space-y-1 text-center ${compact ? 'p-5' : 'p-8'}`}>
            <Paperclip className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{search ? 'No files match your search' : 'No files yet'}</p>
            <p className="mx-auto max-w-xs text-xs text-slate-400">
              {search ? 'Try another name.' : access.canUpload ? 'Upload specs, designs or sign-off evidence so the team has them in one place.' : 'Files shared here will appear in this list.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {attachments.map((att) => {
              const versions = (att.versionHistory?.length || 0) + 1;
              return (
                <li key={att._id} className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B]">
                  <button type="button" onClick={() => setPreviewAttachment(att)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
                    <span className="rounded-lg border border-slate-200/60 bg-slate-50 p-2 dark:border-[#1A3125] dark:bg-[#0A110D]">{fileIcon(att.fileType, att.fileName)}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400">{att.fileName}</span>
                        <span className="rounded border border-emerald-200/60 bg-emerald-50 px-1.5 font-mono text-[10px] font-medium text-emerald-700 dark:border-emerald-800/40 dark:bg-[#00C471]/10 dark:text-emerald-300" title={`${versions} version${versions > 1 ? 's' : ''}`}>
                          v{att.version || 1}
                        </span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
                        <span>{formatBytes(att.fileSize)}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" />
                          {new Date(att.createdAt).toLocaleDateString()}
                        </span>
                        {att.uploadedBy?.name && <span>{att.uploadedBy.name}</span>}
                      </span>
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" onClick={() => setPreviewAttachment(att)} title="Preview and version history" aria-label={`Preview ${att.fileName}`} className={iconBtn}>
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => open(att)} disabled={busyId === att._id} title="Open in a new tab" aria-label={`Open ${att.fileName}`} className={iconBtn}>
                      {busyId === att._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5" />}
                    </button>
                    <button type="button" onClick={() => download(att)} disabled={busyId === att._id} title="Download" aria-label={`Download ${att.fileName}`} className={iconBtn}>
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    {access.canUpload && (
                      <button type="button" onClick={() => setUpload({ mode: 'version', attachment: att })} title="Upload a new version" aria-label={`Upload a new version of ${att.fileName}`} className={iconBtn}>
                        <History className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {access.canDeleteAttachment(att, modelType) && (
                      <button type="button" onClick={() => setConfirmDelete(att)} title="Delete" aria-label={`Delete ${att.fileName}`} className={`${iconBtn} hover:!text-rose-600 dark:hover:!text-rose-400`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <AttachmentUploadModal
        isOpen={Boolean(upload)}
        onClose={() => setUpload(null)}
        entityType={entityType}
        entityId={entityId}
        mode={upload?.mode || 'new'}
        existingAttachment={upload?.attachment || null}
      />

      <AttachmentPreviewModal isOpen={Boolean(previewAttachment)} onClose={() => setPreviewAttachment(null)} attachment={previewAttachment} />

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        busy={isDeleting}
        icon={Trash2}
        title="Delete this file?"
        subtitle={confirmDelete && `${confirmDelete.fileName} and all its versions will be removed.`}
        footer={
          <>
            <button type="button" onClick={() => setConfirmDelete(null)} disabled={isDeleting} className={btn.quiet}>
              Keep file
            </button>
            <button type="button" onClick={handleDelete} disabled={isDeleting} className={btn.danger}>
              {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete file
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">This can't be undone.</p>
      </Dialog>
    </div>
  );
}
