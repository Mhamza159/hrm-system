/**
 * @file ProjectExportModal.jsx
 * @description Modal for exporting projects and tasks to Excel (.xlsx) or CSV.
 *
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 */

import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { Download, FileSpreadsheet, FileText, Layers, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { getApiBaseUrl } from '../../../lib/baseApi.js';
import { Dialog, Field, Choice, btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export function ProjectExportModal({ isOpen, onClose }) {
  const [entity, setEntity] = useState('projects'); // 'projects' | 'tasks'
  const [format, setFormat] = useState('xlsx'); // 'xlsx' | 'csv'
  const [status, setStatus] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const accessToken = useSelector((state) => state.auth?.accessToken);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      params.append('format', format);
      if (status) params.append('status', status);

      const endpoint = `${getApiBaseUrl()}/${entity === 'projects' ? 'projects' : 'tasks'}/export`;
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

      toast.success(`${entity === 'projects' ? 'Projects' : 'Tasks'} export downloaded successfully!`);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Export error occurred');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen}
      onClose={onClose}
      busy={isExporting}
      icon={Download}
      title="Export"
      subtitle="Download projects or tasks as a spreadsheet."
     
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isExporting} className={btn.quiet}>
            Cancel
          </button>
          <button type="button" onClick={handleExport} disabled={isExporting} className={btn.primary}>
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="What to export">
          <Choice
            name="export-entity"
            value={entity}
            onChange={(v) => {
              setEntity(v);
              setStatus(''); // project and task statuses differ
            }}
            options={[
              { value: 'projects', label: 'Projects', description: 'Details, status and budgets', icon: Layers },
              { value: 'tasks', label: 'Tasks', description: 'Stages, assignees and hours', icon: CheckCircle2 }
            ]}
          />
        </Field>

        <Field label="File format">
          <Choice
            name="export-format"
            value={format}
            onChange={setFormat}
            options={[
              { value: 'xlsx', label: 'Excel (.xlsx)', description: 'Formatted workbook', icon: FileSpreadsheet },
              { value: 'csv', label: 'CSV (.csv)', description: 'Plain table data', icon: FileText }
            ]}
          />
        </Field>

        <Field label="Status" htmlFor="export-status" optional>
          <Select id="export-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
            <option value="">All statuses</option>
            {entity === 'projects' ? (
              <>
                <option value="active">Active</option>
                <option value="in_progress">In progress</option>
                <option value="planning">Planning</option>
                <option value="on_hold">On hold</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </>
            ) : (
              <>
                <option value="todo">To do</option>
                <option value="in_progress">In progress</option>
                <option value="review">Review</option>
                <option value="completed">Completed</option>
              </>
            )}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}

export default ProjectExportModal;
