/**
 * @file ProjectExportModal.jsx
 * @description Centered Modal for Exporting Projects and Tasks to Excel (.xlsx) or CSV.
 * 
 * SPECIFICATION & DESIGN:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Design: Elvara Emerald / Linear Dark Craft with hairline borders & centered backdrop.
 */

import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import {
  X,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export function ProjectExportModal({ isOpen, onClose }) {
  useModalDismiss(isOpen, onClose);
  const [entity, setEntity] = useState('projects'); // 'projects' | 'tasks'
  const [format, setFormat] = useState('xlsx'); // 'xlsx' | 'csv'
  const [status, setStatus] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const accessToken = useSelector((state) => state.auth?.accessToken);

  if (!isOpen) return null;

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      params.append('format', format);
      if (status) params.append('status', status);

      const endpoint = entity === 'projects' ? '/api/v1/projects/export' : '/api/v1/tasks/export';
      const url = `${endpoint}?${params.toString()}`;

      const headers = {};
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }

      const res = await fetch(url, {
        method: 'GET',
        headers,
        credentials: 'include'
      });

      if (!res.ok) {
        let msg = 'Failed to export data.';
        try {
          const errData = await res.json();
          msg = errData.message || msg;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${entity}_export_${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);

      toast.success(
        `${entity === 'projects' ? 'Projects' : 'Tasks'} export downloaded successfully!`
      );
      onClose();
    } catch (err) {
      toast.error(err.message || 'Export error occurred');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E2235]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Export Enterprise Portfolio
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Download verified project rosters or task checklists
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A1D2B] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Entity Type Picker */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Dataset to Export
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEntity('projects')}
                className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 cursor-pointer ${
                  entity === 'projects'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <Layers className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Projects Portfolio</div>
                  <div className="text-[11px] text-slate-400">Charters, status & budgets</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setEntity('tasks')}
                className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 cursor-pointer ${
                  entity === 'tasks'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Task Master Sheet</div>
                  <div className="text-[11px] text-slate-400">Stages, assignees & hours</div>
                </div>
              </button>
            </div>
          </div>

          {/* Format Selection */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              File Format
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${
                  format === 'xlsx'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">Excel Workbook (.xlsx)</div>
                  <div className="text-[10px] text-slate-400">Styled Emerald corporate table</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${
                  format === 'csv'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">CSV Stream (.csv)</div>
                  <div className="text-[10px] text-slate-400">Sanitized raw table data</div>
                </div>
              </button>
            </div>
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Status Filter (Optional)
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-800 dark:text-slate-200 text-sm focus:outline-none focus:border-emerald-500/60 transition"
            >
              <option value="">All Statuses</option>
              {entity === 'projects' ? (
                <>
                  <option value="active">Active</option>
                  <option value="in_progress">In Progress</option>
                  <option value="planning">Planning</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                  <option value="archived">Archived</option>
                </>
              ) : (
                <>
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="review">Review</option>
                  <option value="completed">Completed</option>
                </>
              )}
            </select>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-[#1E2235] bg-slate-50/50 dark:bg-[#0A0B10]">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1E2235] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#161926] transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="h-9 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Generate & Download</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default ProjectExportModal;
