/**
 * @file PayslipPreviewModal.jsx
 * @description Opens a salary slip. Pass `payslip` (anything with an _id) to load the server's slip
 * view, or `view` to show one already loaded (the sample template).
 */

import React, { useEffect, useState } from 'react';
import { X, Printer, Download, AlertTriangle } from 'lucide-react';
import { useGetPayslipViewQuery } from '../payrollApi.js';
import { PayslipDocument } from './PayslipDocument.jsx';
import { MONTHS } from './PayrollParts.jsx';

export function PayslipPreviewModal({ isOpen, onClose, payslip, view: givenView, onDownloadPdf }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const slipId = payslip?._id;
  const { currentData, isFetching, isError, refetch } = useGetPayslipViewQuery(slipId, { skip: !isOpen || !slipId || Boolean(givenView) });
  const view = givenView || currentData?.data;

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || (!payslip && !givenView)) return null;

  const title = view?.period?.label || (payslip?.month ? `${MONTHS[payslip.month - 1]} ${payslip.year}` : 'Salary slip');

  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      await onDownloadPdf(slipId);
    } finally {
      setIsDownloading(false);
    }
  };

  const btn =
    'inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Salary slip ${title}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="min-h-full flex items-start justify-center p-4 sm:p-8">
        <div className="w-full max-w-[52rem] space-y-3">
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 shadow-sm">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {view?.employee?.name ? `${view.employee.name} · ${title}` : title}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{view?.isSample ? 'Sample with your company details' : view?.reference || 'Loading slip…'}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onDownloadPdf && slipId && !givenView && (
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={isDownloading || !view}
                  className={`${btn} border-emerald-600 bg-[#00C471] text-white hover:bg-[#049856]`}
                >
                  <Download className="w-3.5 h-3.5" />
                  {isDownloading ? 'Downloading…' : 'Download PDF'}
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!view}
                className={`${btn} border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800`}
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 grid place-items-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {view && !isFetching ? (
            <PayslipDocument view={view} />
          ) : isError ? (
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 p-8 text-center">
              <AlertTriangle className="w-6 h-6 text-rose-500 mx-auto" />
              <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">This salary slip could not be loaded.</p>
              <p className="text-xs text-slate-500">It may not be released yet, or you may not have access to it.</p>
              <button type="button" onClick={refetch} className={`${btn} mt-4 border-slate-200 text-slate-700 hover:bg-slate-50`}>
                Try again
              </button>
            </div>
          ) : (
            <div className="rounded-lg bg-white border border-slate-200 p-8 space-y-4 animate-pulse" aria-busy="true">
              <div className="h-6 w-1/3 bg-slate-100 rounded" />
              <div className="h-0.5 bg-slate-100" />
              <div className="grid grid-cols-2 gap-8">
                {[0, 1].map((i) => (
                  <div key={i} className="space-y-2">
                    {[0, 1, 2, 3].map((j) => (
                      <div key={j} className="h-3.5 bg-slate-100 rounded" />
                    ))}
                  </div>
                ))}
              </div>
              <div className="h-16 bg-slate-100 rounded" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
