/**
 * @file AttachmentPreviewModal.jsx
 * @description Preview of one attachment plus its version history. Files are private: the current
 * version is fetched as a blob URL (useLazyGetAttachmentFileUrlQuery) and revoked when no longer shown.
 * Older versions are listed for the record only; the backend serves only the current file.
 */

import React, { useEffect, useState } from 'react';
import { FileText, Download, History, FileSpreadsheet, FileCode, FileArchive, Image as ImageIcon, Clock, Loader2, Eye } from 'lucide-react';
import { toast } from 'sonner';
import { useLazyGetAttachmentFileUrlQuery } from '../attachmentsApi.js';
import { Dialog, btn } from '../../../components/common/kit.jsx';

export const fileIcon = (fileType, fileName = '', size = 'h-4 w-4') => {
  const mime = fileType?.toLowerCase() || '';
  const ext = fileName?.split('.')?.pop()?.toLowerCase() || '';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return <ImageIcon className={`${size} text-emerald-500`} />;
  if (mime.includes('pdf') || ext === 'pdf') return <FileText className={`${size} text-rose-500`} />;
  if (mime.includes('excel') || mime.includes('spreadsheet') || ['xls', 'xlsx', 'csv'].includes(ext)) return <FileSpreadsheet className={`${size} text-emerald-600`} />;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return <FileArchive className={`${size} text-amber-500`} />;
  if (['json', 'js', 'html', 'css', 'ts', 'jsx', 'tsx'].includes(ext)) return <FileCode className={`${size} text-sky-500`} />;
  return <FileText className={`${size} text-slate-400`} />;
};

export const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${['B', 'KB', 'MB', 'GB'][i]}`;
};

const isImageFile = (a) => a?.fileType?.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(a?.fileName || '');
const isPdfFile = (a) => a?.fileType?.includes('pdf') || /\.pdf$/i.test(a?.fileName || '');

/** Open (new tab) or download the current version of an attachment through the private file endpoint. */
export function useAttachmentFile() {
  const [fetchUrl] = useLazyGetAttachmentFileUrlQuery();
  const [busyId, setBusyId] = useState(null);
  const run = async (att, download) => {
    setBusyId(att._id);
    try {
      const url = await fetchUrl(att._id).unwrap();
      const a = document.createElement('a');
      a.href = url;
      if (download) a.download = att.fileName || 'file';
      else a.target = '_blank';
      a.rel = 'noopener';
      a.click();
      // The new tab or download has its own reference by now
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not open the file. Try again or ask the uploader to re-upload it.');
    } finally {
      setBusyId(null);
    }
  };
  return { busyId, open: (att) => run(att, false), download: (att) => run(att, true) };
}

export default function AttachmentPreviewModal({ isOpen, onClose, attachment }) {
  const [fetchUrl] = useLazyGetAttachmentFileUrlQuery();
  const { download, busyId } = useAttachmentFile();
  const [blobUrl, setBlobUrl] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const previewable = isImageFile(attachment) || isPdfFile(attachment);

  // Images and PDFs render inline from a blob URL that is revoked when the preview closes
  useEffect(() => {
    if (!isOpen || !attachment?._id || !previewable) return undefined;
    let url = null;
    let live = true;
    setBlobUrl(null);
    setLoadError(null);
    fetchUrl(attachment._id)
      .unwrap()
      .then((u) => {
        url = u;
        if (live) setBlobUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((err) => live && setLoadError(err?.data?.message || 'Could not load the preview.'));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [isOpen, attachment?._id, attachment?.version, previewable, fetchUrl]);

  const history = attachment?.versionHistory || [];

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={Boolean(isOpen && attachment)}
      onClose={onClose}
     
      title={attachment?.fileName || 'File'}
      subtitle={attachment && `Version ${attachment.version || 1} · ${formatBytes(attachment.fileSize)} · uploaded by ${attachment.uploadedBy?.name || 'a team member'}`}
      footer={
        attachment && (
          <>
            <button type="button" onClick={onClose} className={btn.quiet}>
              Close
            </button>
            <button type="button" onClick={() => download(attachment)} disabled={busyId === attachment._id} className={btn.primary}>
              {busyId === attachment._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download current version
            </button>
          </>
        )
      }
    >
      {attachment && (
        <div className="space-y-5">
          <div className="flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1A3125] dark:bg-[#0A110D]">
            {!previewable ? (
              <div className="space-y-3 p-6 text-center">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10">{fileIcon(attachment.fileType, attachment.fileName, 'h-6 w-6')}</div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">This file type can't be previewed here</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Download it to open it on your device.</p>
              </div>
            ) : loadError ? (
              <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
                {loadError}
              </p>
            ) : !blobUrl ? (
              <Loader2 className="h-5 w-5 animate-spin text-emerald-500" aria-label="Loading preview" />
            ) : isImageFile(attachment) ? (
              <img src={blobUrl} alt={attachment.fileName} className="max-h-[460px] w-auto max-w-full rounded-lg object-contain" />
            ) : (
              <iframe src={blobUrl} title={attachment.fileName} className="h-[460px] w-full rounded-lg border-0" />
            )}
          </div>

          {attachment.description && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1A3125] dark:bg-[#0A110D]">
              <h4 className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-300">Description</h4>
              <p className="whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-400">{attachment.description}</p>
            </div>
          )}

          {history.length > 0 && (
            <section className="space-y-2">
              <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <History className="h-4 w-4 text-emerald-500" />
                Version history ({history.length + 1} versions)
              </h4>
              <ol className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
                <li className="flex items-center gap-3 bg-emerald-50/50 p-3 dark:bg-[#00C471]/10">
                  <span className="rounded bg-[#00C471] px-2 py-0.5 font-mono text-xs font-semibold text-white">v{attachment.version || 1}</span>
                  <div className="min-w-0 text-xs">
                    <span className="block truncate font-medium text-slate-900 dark:text-white">{attachment.fileName}</span>
                    <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Eye className="h-3 w-3" /> Current version · {formatBytes(attachment.fileSize)}
                    </span>
                  </div>
                </li>
                {[...history].reverse().map((item, idx) => (
                  <li key={item._id || idx} className="flex items-center gap-3 p-3">
                    <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 dark:bg-[#1A3125] dark:text-slate-300">v{item.version}</span>
                    <div className="min-w-0 text-xs">
                      <span className="block truncate font-medium text-slate-800 dark:text-slate-200">{item.fileName}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-slate-500 dark:text-slate-400">
                        <span>{formatBytes(item.fileSize)}</span>
                        {item.uploadedAt && (
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {new Date(item.uploadedAt).toLocaleDateString()}
                          </span>
                        )}
                        {item.uploadedBy?.name && <span>{item.uploadedBy.name}</span>}
                      </span>
                      {item.notes && <p className="mt-0.5 text-[11px] italic text-slate-400">"{item.notes}"</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <p className="text-[11px] text-slate-400">Only the current version can be downloaded. Earlier versions are kept for the record.</p>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
