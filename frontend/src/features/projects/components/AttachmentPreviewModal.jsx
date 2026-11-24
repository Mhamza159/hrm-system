/**
 * @file AttachmentPreviewModal.jsx
 * @description Centered Modal for in-app Attachment Inspection, Media Preview, & Version History.
 */

import React from 'react';
import {
  X,
  FileText,
  Download,
  History,
  FileSpreadsheet,
  FileCode,
  FileArchive,
  Image as ImageIcon,
  ExternalLink,
  Clock,
  User
} from 'lucide-react';

const getFileIcon = (fileType, fileName = '') => {
  const mime = fileType?.toLowerCase() || '';
  const ext = fileName?.split('.')?.pop()?.toLowerCase() || '';

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return <ImageIcon className="w-5 h-5 text-emerald-500" />;
  }
  if (mime.includes('pdf') || ext === 'pdf') {
    return <FileText className="w-5 h-5 text-rose-500" />;
  }
  if (mime.includes('excel') || mime.includes('spreadsheet') || ['xls', 'xlsx', 'csv'].includes(ext)) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-600" />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return <FileArchive className="w-5 h-5 text-amber-500" />;
  }
  if (['json', 'js', 'html', 'css', 'ts', 'jsx', 'tsx'].includes(ext)) {
    return <FileCode className="w-5 h-5 text-sky-500" />;
  }
  return <FileText className="w-5 h-5 text-slate-400" />;
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

export default function AttachmentPreviewModal({ isOpen, onClose, attachment }) {
  if (!isOpen || !attachment) return null;

  const isImage =
    attachment.fileType?.startsWith('image/') ||
    /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(attachment.fileName);

  const isPdf =
    attachment.fileType?.includes('pdf') ||
    /\.pdf$/i.test(attachment.fileName);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-white dark:bg-[#0D1512] border border-slate-200 dark:border-[#1E3329] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-[#1A2E24] bg-slate-50/50 dark:bg-[#111D17]/50">
          <div className="flex items-center space-x-3 truncate pr-4">
            <div className="p-2 rounded-xl bg-slate-100 dark:bg-[#16271F] border border-slate-200/60 dark:border-[#1E382B]">
              {getFileIcon(attachment.fileType, attachment.fileName)}
            </div>
            <div className="truncate">
              <div className="flex items-center space-x-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-emerald-100 truncate">
                  {attachment.fileName}
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-mono font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
                  v{attachment.version || 1}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatBytes(attachment.fileSize)} • Uploaded by {attachment.uploadedBy?.name || 'User'}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 flex-shrink-0">
            <a
              href={attachment.fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={attachment.fileName}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#16271F] dark:hover:bg-[#1E382B] rounded-lg border border-slate-200/60 dark:border-[#1E382B] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body / Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Main Visual Preview */}
          <div className="flex items-center justify-center min-h-[300px] max-h-[500px] bg-slate-50 dark:bg-[#070D0B] rounded-xl border border-slate-200/60 dark:border-[#182B22] p-4 overflow-hidden">
            {isImage ? (
              <img
                src={attachment.fileUrl}
                alt={attachment.fileName}
                className="max-h-[460px] w-auto max-w-full object-contain rounded-lg shadow-sm"
              />
            ) : isPdf ? (
              <iframe
                src={attachment.fileUrl}
                title={attachment.fileName}
                className="w-full h-[460px] rounded-lg border-0"
              />
            ) : (
              <div className="text-center p-8 space-y-3">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  {getFileIcon(attachment.fileType, attachment.fileName)}
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-emerald-100">
                    Direct in-browser preview not supported for this file format
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Download file to inspect its full content locally.
                  </p>
                </div>
                <a
                  href={attachment.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={attachment.fileName}
                  className="inline-flex items-center space-x-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {attachment.fileName}</span>
                </a>
              </div>
            )}
          </div>

          {/* Description / Notes */}
          {attachment.description && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111D17]/60 border border-slate-200/60 dark:border-[#1A2E24]">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                Description / Notes
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                {attachment.description}
              </p>
            </div>
          )}

          {/* Version History Section */}
          {attachment.versionHistory && attachment.versionHistory.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center space-x-2 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                <History className="w-4 h-4 text-emerald-500" />
                <span>Revision & Version History ({attachment.versionHistory.length + 1} revisions)</span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-[#16271F] rounded-xl border border-slate-200/60 dark:border-[#1E382B] overflow-hidden bg-slate-50/30 dark:bg-[#0D1512]">
                {/* Current Active Version Item */}
                <div className="flex items-center justify-between p-3.5 bg-emerald-50/30 dark:bg-emerald-950/20">
                  <div className="flex items-center space-x-3 truncate">
                    <span className="px-2 py-0.5 rounded text-xs font-mono font-semibold bg-emerald-600 text-white">
                      v{attachment.version} (Active)
                    </span>
                    <div className="truncate text-xs">
                      <span className="font-medium text-slate-900 dark:text-emerald-100 truncate block">
                        {attachment.fileName}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatBytes(attachment.fileSize)} • Current revision
                      </span>
                    </div>
                  </div>
                  <a
                    href={attachment.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:text-emerald-500"
                    title="Open current file"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                {/* Past Versions */}
                {[...attachment.versionHistory].reverse().map((item, idx) => (
                  <div key={item._id || idx} className="flex items-center justify-between p-3.5 hover:bg-slate-50 dark:hover:bg-[#111D17]">
                    <div className="flex items-center space-x-3 truncate">
                      <span className="px-2 py-0.5 rounded text-xs font-mono font-medium bg-slate-200 text-slate-700 dark:bg-[#1E3329] dark:text-slate-300">
                        v{item.version}
                      </span>
                      <div className="truncate text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate block">
                          {item.fileName}
                        </span>
                        <div className="flex items-center space-x-2 text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>{formatBytes(item.fileSize)}</span>
                          <span>•</span>
                          <span className="flex items-center space-x-1">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(item.uploadedAt).toLocaleDateString()}</span>
                          </span>
                          {item.uploadedBy?.name && (
                            <>
                              <span>•</span>
                              <span className="flex items-center space-x-1">
                                <User className="w-3 h-3" />
                                <span>{item.uploadedBy.name}</span>
                              </span>
                            </>
                          )}
                        </div>
                        {item.notes && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 italic mt-0.5">
                            "{item.notes}"
                          </p>
                        )}
                      </div>
                    </div>
                    <a
                      href={item.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-slate-400 hover:text-emerald-500 transition-colors"
                      title="Download historical revision"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 dark:border-[#1A2E24] bg-slate-50/50 dark:bg-[#111D17]/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#16271F] dark:hover:bg-[#1E382B] rounded-lg transition-colors"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
