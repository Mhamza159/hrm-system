/**
 * @file PayslipTemplatePage.jsx
 * @description Shows what every salary slip looks like, filled with sample pay and the real company
 * profile, and where each part of the slip comes from.
 */

import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Download, Printer, Building2, UserRound, Wallet, CalendarCheck2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { useGetPayslipTemplateQuery } from '../payrollApi.js';
import { PayslipDocument } from '../components/PayslipDocument.jsx';

const SOURCES = [
  { icon: Building2, title: 'Company', text: 'Name, legal name, address, phone, email, NTN and logo from company settings.', link: '/settings', linkText: 'Edit company profile' },
  { icon: UserRound, title: 'Employee', text: 'Code, designation, department, joining date, CNIC and bank account from the employee profile. CNIC and account are always masked.' },
  { icon: CalendarCheck2, title: 'Attendance', text: 'Working days, presence, unpaid leave, late deductions and overtime from the locked attendance month.' },
  { icon: Wallet, title: 'Pay', text: 'Earnings and deductions from the salary structure, loans, encashments, expenses and any adjustments made during review.' },
  { icon: ShieldCheck, title: 'Release', text: 'Employees see their slip only after the run is approved. Method, date and reference appear once it is disbursed.' }
];

export function PayslipTemplatePage() {
  const { data, isLoading, isError, refetch } = useGetPayslipTemplateQuery();
  const accessToken = useSelector((state) => state.auth?.accessToken);
  const [downloading, setDownloading] = useState(false);
  const view = data?.data;

  const downloadPdf = async () => {
    setDownloading(true);
    try {
      const res = await fetch('/api/v1/payroll/payslip-template/pdf', {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: 'include'
      });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error('The sample PDF could not be generated. Try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      <BackButton fallback="/payroll/runs" />
      <PageHeader
        title="Salary slip template"
        description="What every employee receives, shown with sample pay and your company details."
        showClock={false}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!view}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={downloadPdf}
              disabled={!view || downloading}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> {downloading ? 'Preparing…' : 'Sample PDF'}
            </button>
          </div>
        }
      />

      {isError ? (
        <ErrorState title="Template unavailable" description="The sample slip could not be loaded." onRetry={refetch} />
      ) : (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_18rem] gap-6 items-start">
          {isLoading || !view ? (
            <div className="h-[56rem] rounded-lg bg-white border border-slate-200 animate-pulse" aria-busy="true" />
          ) : (
            <PayslipDocument view={view} className="max-w-[52rem] w-full mx-auto xl:mx-0" />
          )}

          <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 xl:sticky xl:top-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Where each part comes from</h2>
            <ul className="mt-3 space-y-4">
              {SOURCES.map(({ icon: Icon, title, text, link, linkText }) => (
                <li key={title} className="flex gap-3">
                  <span className="w-8 h-8 shrink-0 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 grid place-items-center">
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{title}</p>
                    <p className="text-slate-500 dark:text-slate-400">{text}</p>
                    {link && (
                      <Link to={link} className="inline-block mt-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                        {linkText}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}
