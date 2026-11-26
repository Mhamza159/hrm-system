/**
 * @file ProjectImportModal.jsx
 * @description Centered Modal for Validated Bulk Ingestion of Projects and Tasks.
 * 
 * SPECIFICATION & DESIGN:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Design: Elvara Emerald / Linear Dark Craft with hairline borders & diagnostic report table.
 * - Restricted to Super Admin & HR Manager via parent permission guard.
 */

import React, { useState, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Loader2,
  Trash2,
  AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useImportProjectsMutation,
  useImportTasksMutation
} from '../projectsAnalyticsApi.js';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export function ProjectImportModal({ isOpen, onClose }) {
  useModalDismiss(isOpen, onClose);
  const [entity, setEntity] = useState('projects'); // 'projects' | 'tasks'
  const [file, setFile] = useState(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const fileInputRef = useRef(null);
  const accessToken = useSelector((state) => state.auth?.accessToken);

  const [importProjects, { isLoading: isImportingProjects }] = useImportProjectsMutation();
  const [importTasks, { isLoading: isImportingTasks }] = useImportTasksMutation();

  const isImporting = isImportingProjects || isImportingTasks;

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      setImportResult(null);
    }
  };

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      const endpoint =
        entity === 'projects'
          ? '/api/v1/projects/import/template'
          : '/api/v1/tasks/import/template';

      const headers = {};
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }

      const res = await fetch(endpoint, {
        method: 'GET',
        headers,
        credentials: 'include'
      });

      if (!res.ok) {
        throw new Error('Failed to download sample import template');
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${entity}_import_template.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);

      toast.success('Sample Excel template downloaded');
    } catch (err) {
      toast.error(err.message || 'Template download error');
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!file) {
      toast.error('Please select an Excel or CSV file to import');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
      let res;
      if (entity === 'projects') {
        res = await importProjects(formData).unwrap();
      } else {
        res = await importTasks(formData).unwrap();
      }

      setImportResult(res.data);
      if (res.data?.importedCount > 0) {
        toast.success(`Successfully imported ${res.data.importedCount} ${entity}!`);
      }
      if (res.data?.failedCount > 0) {
        toast.warning(`${res.data.failedCount} rows had validation errors.`);
      }
    } catch (err) {
      toast.error(err.data?.message || err.message || 'Import failed');
    }
  };

  const handleReset = () => {
    setFile(null);
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-[#1E2235] bg-white dark:bg-[#0F111A] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1E2235] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Bulk Import Engine
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Multi-row validated spreadsheet ingestion with foreign key resolution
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

        {/* Scrollable Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Entity Picker */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Target Entity
              </label>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={isDownloadingTemplate}
                className="text-xs text-emerald-500 hover:text-emerald-400 font-medium flex items-center gap-1 transition"
              >
                {isDownloadingTemplate ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>Download Sample Template</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setEntity('projects');
                  handleReset();
                }}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-3 cursor-pointer ${
                  entity === 'projects'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">Projects Portfolio</div>
                  <div className="text-[10px] text-slate-400">Requires Client & Department codes</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEntity('tasks');
                  handleReset();
                }}
                className={`p-3 rounded-xl border text-left transition flex items-center gap-3 cursor-pointer ${
                  entity === 'tasks'
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-500 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">Tasks Checklist</div>
                  <div className="text-[10px] text-slate-400">Requires Project Code & Assignee emails</div>
                </div>
              </button>
            </div>
          </div>

          {/* File Upload Drop Area */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Select Spreadsheet (.xlsx, .csv)
            </label>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
            />

            {!file ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-[#1E2235] hover:border-emerald-500/50 rounded-2xl p-8 text-center cursor-pointer transition bg-slate-50/50 dark:bg-[#161926]/40 hover:bg-emerald-500/5 group"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1">
                  Click to browse or drop spreadsheet file
                </div>
                <p className="text-xs text-slate-400">
                  Supports Microsoft Excel (.xlsx) or CSV files up to 10MB
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {file.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {(file.size / 1024).toFixed(1)} KB • Ready for dry-run verification
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Import Diagnostic Report */}
          {importResult && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-[#1E2235] bg-slate-50 dark:bg-[#161926]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Imported Successfully:
                  </span>
                  <span className="text-xs font-bold text-emerald-500">
                    {importResult.importedCount}
                  </span>
                </div>
                {importResult.failedCount > 0 && (
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Row Failures:
                    </span>
                    <span className="text-xs font-bold text-amber-500">
                      {importResult.failedCount}
                    </span>
                  </div>
                )}
              </div>

              {/* Row-by-row error diagnostics */}
              {importResult.errors?.length > 0 && (
                <div>
                  <h4 className="text-xs font-medium text-slate-400 mb-2 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                    <span>Row Validation Diagnostics ({importResult.errors.length})</span>
                  </h4>
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 space-y-2">
                    {importResult.errors.map((err, i) => (
                      <div
                        key={i}
                        className="text-xs text-rose-300 flex items-start gap-2 bg-rose-950/20 p-2 rounded-lg"
                      >
                        <span className="font-mono font-bold text-rose-400 shrink-0">
                          Row {err.row}:
                        </span>
                        <span>
                          <strong className="text-slate-200 font-mono">[{err.field}]</strong>{' '}
                          {err.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-[#1E2235] bg-slate-50/50 dark:bg-[#0A0B10] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1E2235] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#161926] transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleExecuteImport}
            disabled={!file || isImporting}
            className="h-9 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 transition disabled:opacity-50"
          >
            {isImporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>Process & Import</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default ProjectImportModal;
