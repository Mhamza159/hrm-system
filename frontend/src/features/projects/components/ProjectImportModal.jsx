/**
 * @file ProjectImportModal.jsx
 * @description Modal for validated bulk import of projects and tasks from a spreadsheet.
 *
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Projects need project.manage, tasks need task.manage (useProjectAccess).
 */

import React, { useState, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, FileDown, Loader2, Trash2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useImportProjectsMutation, useImportTasksMutation } from '../projectsAnalyticsApi.js';
import { getApiBaseUrl } from '../../../lib/baseApi.js';
import { Dialog, Field, Choice, btn } from '../../../components/common/kit.jsx';

/** Each import kind is offered only when the caller says the user may create those records */
export function ProjectImportModal({ isOpen, onClose, canImportTasks = true, canImportProjects = true, defaultEntity = 'projects' }) {
  const [picked, setEntity] = useState(defaultEntity); // 'projects' | 'tasks'; clamped to the allowed tab below
  const entity = !canImportProjects ? 'tasks' : !canImportTasks ? 'projects' : picked;
  const [file, setFile] = useState(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const fileInputRef = useRef(null);
  const accessToken = useSelector((state) => state.auth?.accessToken);

  const [importProjects, { isLoading: isImportingProjects }] = useImportProjectsMutation();
  const [importTasks, { isLoading: isImportingTasks }] = useImportTasksMutation();

  const isImporting = isImportingProjects || isImportingTasks;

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
      const endpoint = entity === 'projects' ? `${getApiBaseUrl()}/projects/import/template` : `${getApiBaseUrl()}/tasks/import/template`;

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

  const entityOptions = [
    canImportProjects && { value: 'projects', label: 'Projects', description: 'Needs client and department codes', icon: FileSpreadsheet },
    canImportTasks && { value: 'tasks', label: 'Tasks', description: 'Needs project code and assignee emails', icon: CheckCircle2 }
  ].filter(Boolean);

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen && (canImportTasks || canImportProjects)}
      onClose={onClose}
      busy={isImporting}
      icon={Upload}
      title="Import"
      subtitle="Add projects or tasks in bulk from a spreadsheet. Every row is checked before it is saved."
     
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.quiet}>
            Close
          </button>
          <button type="button" onClick={handleExecuteImport} disabled={!file || isImporting} className={btn.primary}>
            {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Import
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">What to import</span>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={isDownloadingTemplate}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50 dark:text-emerald-400 dark:hover:text-emerald-300"
            >
              {isDownloadingTemplate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
              Download sample file
            </button>
          </div>
          <Choice
            name="import-entity"
            value={entity}
            onChange={(v) => {
              setEntity(v);
              handleReset();
            }}
            options={entityOptions}
          />
        </div>

        <Field label="Spreadsheet (.xlsx or .csv)">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="hidden"
          />
          {!file ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-[#00C471] hover:bg-emerald-50/50 dark:border-[#1A3125] dark:bg-[#0A110D] dark:hover:border-[#00C471] dark:hover:bg-[#00C471]/5"
            >
              <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
                <Upload className="h-5 w-5" />
              </span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">Choose a file</span>
              <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">Excel (.xlsx) or CSV, up to 10 MB</span>
            </button>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-[#00C471]/30 dark:bg-[#00C471]/10">
              <div className="flex min-w-0 items-center gap-3">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">{file.name}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">{(file.size / 1024).toFixed(1)} KB</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Remove file"
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </Field>

        {importResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-[#1A3125] dark:bg-[#0A110D]">
              <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Imported <strong className="text-slate-900 dark:text-white">{importResult.importedCount}</strong>
              </span>
              {importResult.failedCount > 0 && (
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Failed <strong className="text-slate-900 dark:text-white">{importResult.failedCount}</strong>
                </span>
              )}
            </div>

            {importResult.errors?.length > 0 && (
              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <AlertCircle className="h-4 w-4 text-rose-500" />
                  Rows with problems ({importResult.errors.length})
                </h4>
                <ul className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
                  {importResult.errors.map((err, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <span className="shrink-0 font-mono font-bold text-rose-700 dark:text-rose-300">Row {err.row}:</span>
                      <span>
                        <strong className="font-mono text-slate-900 dark:text-white">[{err.field}]</strong> {err.message}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

export default ProjectImportModal;
