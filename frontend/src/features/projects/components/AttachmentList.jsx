/**
 * @file AttachmentList.jsx
 * @description Enterprise Reusable Attachment Gallery & Versioning Table for Teams, Projects, Tasks, and Subtasks.
 */

import React, { useState } from 'react';
import {
  FileText,
  UploadCloud,
  Eye,
  Download,
  Trash2,
  Search,
  History,
  Image as ImageIcon,
  FileSpreadsheet,
  FileArchive,
  FileCode,
  Clock,
  User,
  Paperclip,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { useGetAttachmentsQuery, useDeleteAttachmentMutation } from '../attachmentsApi.js';
import AttachmentUploadModal from './AttachmentUploadModal.jsx';
import AttachmentPreviewModal from './AttachmentPreviewModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { useAuth } from '../../../hooks/useAuth.js';

const getFileIcon = (fileType, fileName = '') => {
  const mime = fileType?.toLowerCase() || '';
  const ext = fileName?.split('.')?.pop()?.toLowerCase() || '';

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return <ImageIcon className="w-4 h-4 text-emerald-500" />;
  }
  if (mime.includes('pdf') || ext === 'pdf') {
    return <FileText className="w-4 h-4 text-rose-500" />;
  }
  if (mime.includes('excel') || mime.includes('spreadsheet') || ['xls', 'xlsx', 'csv'].includes(ext)) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600" />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return <FileArchive className="w-4 h-4 text-amber-500" />;
  }
  if (['json', 'js', 'html', 'css', 'ts', 'jsx', 'tsx'].includes(ext)) {
    return <FileCode className="w-4 h-4 text-sky-500" />;
  }
  return <FileText className="w-4 h-4 text-slate-400" />;
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

export default function AttachmentList({
  entityType = 'Project',
  entityId,
  title = 'Attachments & Assets',
  compact = false
}) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState('new');
  const [selectedForVersion, setSelectedForVersion] = useState(null);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  const { data, isLoading } = useGetAttachmentsQuery(
    { entityType, entityId, search },
    { skip: !entityId }
  );

  const [deleteAttachment, { isLoading: isDeleting }] = useDeleteAttachmentMutation();

  const attachments = data?.data || [];

  const handleOpenNewVersion = (att) => {
    setSelectedForVersion(att);
    setUploadMode('version');
    setIsUploadOpen(true);
  };

  const handleOpenNewUpload = () => {
    setSelectedForVersion(null);
    setUploadMode('new');
    setIsUploadOpen(true);
  };

  const handleDelete = async (att) => {
    if (!window.confirm(`Are you sure you want to delete "${att.fileName}"?`)) return;

    try {
      await deleteAttachment(att._id).unwrap();
      toast.success(`Attachment "${att.fileName}" deleted`);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to delete attachment');
    }
  };

  return (
    <div className="space-y-3">
      {/* List Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Paperclip className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-emerald-100 uppercase tracking-wider">
              {title}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {attachments.length} file{attachments.length !== 1 ? 's' : ''} linked to this {entityType}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {attachments.length > 3 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search files..."
                className="pl-8 pr-2.5 py-1 text-xs rounded-lg bg-slate-50 dark:bg-[#111D17] border border-slate-200 dark:border-[#1E382B] text-slate-900 dark:text-emerald-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          )}

          <Can I="attachment.upload">
            <button
              onClick={handleOpenNewUpload}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          </Can>
        </div>
      </div>

      {/* Content Container */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1E3329] bg-white dark:bg-[#0D1512] overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center space-x-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
            <span>Loading attachments...</span>
          </div>
        ) : attachments.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Paperclip className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No files or documents attached yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-xs mx-auto">
              Upload project charters, design mockups, technical specifications, or sign-off evidence.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#16271F]">
            {attachments.map((att) => {
              const isUploader = att.uploadedBy?._id === user?._id || att.uploadedBy === user?._id;
              const hasHistory = att.versionHistory && att.versionHistory.length > 0;

              return (
                <div
                  key={att._id}
                  className="flex items-center justify-between p-3 hover:bg-slate-50/60 dark:hover:bg-[#111D17]/50 transition-colors group"
                >
                  {/* Left: Icon & File Meta */}
                  <div className="flex items-center space-x-3 truncate pr-4">
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#16271F] border border-slate-200/50 dark:border-[#1E382B]">
                      {getFileIcon(att.fileType, att.fileName)}
                    </div>
                    <div className="truncate">
                      <div className="flex items-center space-x-2">
                        <span
                          onClick={() => setPreviewAttachment(att)}
                          className="text-xs font-semibold text-slate-900 dark:text-emerald-100 truncate hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                        >
                          {att.fileName}
                        </span>
                        <span
                          onClick={() => setPreviewAttachment(att)}
                          className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-mono font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40 cursor-pointer"
                          title={hasHistory ? `${att.versionHistory.length} previous versions. Click to inspect` : 'Version 1'}
                        >
                          v{att.version || 1}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2 text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        <span>{formatBytes(att.fileSize)}</span>
                        <span>•</span>
                        <span className="flex items-center space-x-1">
                          <Clock className="w-2.5 h-2.5" />
                          <span>{new Date(att.createdAt).toLocaleDateString()}</span>
                        </span>
                        {att.uploadedBy?.name && (
                          <>
                            <span>•</span>
                            <span className="flex items-center space-x-1">
                              <User className="w-2.5 h-2.5" />
                              <span>{att.uploadedBy.name}</span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center space-x-1 flex-shrink-0">
                    <button
                      onClick={() => setPreviewAttachment(att)}
                      title="Preview file & version history"
                      className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>

                    <Can I="attachment.upload">
                      <button
                        onClick={() => handleOpenNewVersion(att)}
                        title="Upload new revision / version"
                        className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    </Can>

                    <a
                      href={att.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={att.fileName}
                      title="Download"
                      className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>

                    {(isUploader || user?.roles?.some((r) => r === 'Super Admin' || r?.name === 'Super Admin')) && (
                      <button
                        onClick={() => handleDelete(att)}
                        disabled={isDeleting}
                        title="Delete attachment"
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16271F] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upload / Revision Modal */}
      <AttachmentUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        entityType={entityType}
        entityId={entityId}
        mode={uploadMode}
        existingAttachment={selectedForVersion}
      />

      {/* Preview & History Modal */}
      <AttachmentPreviewModal
        isOpen={Boolean(previewAttachment)}
        onClose={() => setPreviewAttachment(null)}
        attachment={previewAttachment}
      />
    </div>
  );
}
