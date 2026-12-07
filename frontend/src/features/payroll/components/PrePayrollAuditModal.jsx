/**
 * @file PrePayrollAuditModal.jsx
 * @description 2-Step Pre-Payroll Attendance & Leave Audit Console.
 * 
 * SPECIFICATION:
 * - Module: M9 Payroll (SPEC-pre-payroll-audit-console.md)
 * - Step 1: Pre-Payroll Live Audit Grid with Expandable Daily Punch Evidence
 * - Step 2: Formal Dispatch Confirmation & Payroll Run Creation
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Lock,
  ChevronDown,
  ChevronUp,
  Search,
  Clock,
  Briefcase,
  Building2,
  TrendingUp,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  ShieldAlert,
  Sparkles,
  FileText,
  CreditCard,
  Receipt
} from 'lucide-react';
import { useGetPrePayrollAuditQuery, useGeneratePayrollRunMutation } from '../payrollApi.js';
import { useLockMonthMutation } from '../../attendance/attendanceApi.js';
import { toast } from 'sonner';
import { Select } from '../../../components/common/Select.jsx';

const pkr = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;
const sumOf = (list, key) => list.reduce((a, e) => a + (Number(e[key]) || 0), 0);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Step 2: how the month's payroll adds up, who needs a look, and what happens after generating. */
function RunConfirmation({ audit, employees, totals }) {
  const [y, m] = String(audit.yearMonth || '').split('-').map(Number);
  const period = m ? `${MONTH_NAMES[m - 1]} ${y}` : audit.yearMonth;

  const earnings = [
    ['Base salaries', sumOf(employees, 'baseGrossPaisa')],
    ['Approved overtime', sumOf(employees, 'overtimePayPaisa')],
    ['Leave encashment', sumOf(employees, 'encashmentPayPaisa')],
    ['Expense reimbursements', sumOf(employees, 'expenseReimbursementPaisa')]
  ].filter(([, v], i) => i === 0 || v > 0);
  const known = [
    ['Income tax', sumOf(employees, 'taxWithheldPaisa')],
    ['EOBI (employee share)', sumOf(employees, 'eobiPaisa')],
    ['Provident fund', sumOf(employees, 'providentFundPaisa')],
    ['Unpaid leave', sumOf(employees, 'unpaidLeavePaisa')],
    ['Late arrivals', sumOf(employees, 'latePenaltyPaisa')],
    ['Loan installments', sumOf(employees, 'loanDeductionPaisa')]
  ];
  const knownTotal = known.reduce((a, [, v]) => a + v, 0);
  // Guards against the audit adding a deduction type this list does not name yet
  const other = (totals.totalDeductionsPaisa || 0) - knownTotal;
  const deductions = [...known, ['Other', other]].filter(([, v]) => v > 0);

  const watch = [
    { n: employees.filter((e) => (e.projectedNetPaisa ?? 1) <= 0).length, text: 'would receive no net pay', tone: 'text-rose-700 dark:text-rose-400' },
    { n: employees.filter((e) => (e.unpaidLeaveDays || 0) > 0).length, text: 'have unpaid leave deducted', tone: 'text-amber-700 dark:text-amber-400' },
    { n: employees.filter((e) => (e.latePenaltyDays || 0) > 0).length, text: 'have late-arrival deductions', tone: 'text-amber-700 dark:text-amber-400' },
    { n: employees.filter((e) => (e.loanDeductionPaisa || 0) > 0).length, text: 'repay a loan installment', tone: 'text-slate-700 dark:text-slate-300' }
  ].filter((w) => w.n > 0);

  const Row = ({ label, value, sign }) => (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-slate-600 dark:text-slate-300">{label}</span>
      <span className={sign === '-' ? 'tabular-nums text-rose-600 dark:text-rose-400' : 'tabular-nums text-slate-900 dark:text-white'}>
        {sign === '-' ? '− ' : sign === '+' ? '+ ' : ''}
        {pkr(value)}
      </span>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-4xl mx-auto grid lg:grid-cols-[minmax(0,1fr)_17rem] gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-[#1A3125] flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{period} payroll</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {employees.length} employees, attendance locked. This is how the run will add up.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
              <Lock className="w-3 h-3" /> Locked
            </span>
          </div>
          <div className="px-5 py-3">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-0.5">Earnings</p>
            {earnings.map(([label, v], i) => (
              <Row key={label} label={label} value={v} sign={i === 0 ? '' : '+'} />
            ))}
            <div className="flex items-center justify-between py-1.5 text-sm font-semibold border-t border-dashed border-slate-200 dark:border-slate-700 mt-1">
              <span className="text-slate-800 dark:text-slate-100">Gross pay</span>
              <span className="tabular-nums text-slate-900 dark:text-white">{pkr(totals.totalGrossPaisa)}</span>
            </div>
            <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 mt-3 mb-0.5">Deductions</p>
            {deductions.length === 0 && <p className="text-sm text-slate-400 py-1.5">None</p>}
            {deductions.map(([label, v]) => (
              <Row key={label} label={label} value={v} sign="-" />
            ))}
          </div>
          <div className="mx-3 mb-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">Net to employees</span>
            <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">{pkr(totals.totalNetPaisa)}</span>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] p-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">Worth a look</h4>
            {watch.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Nothing unusual this month.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {watch.map((w) => (
                  <li key={w.text} className={w.tone}>
                    <b className="tabular-nums">{w.n}</b> {w.n === 1 ? 'employee' : 'employees'} {w.text}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-slate-400">Each can be adjusted on the run before approval.</p>
          </section>
          <section className="rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] p-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">After you generate</h4>
            <ol className="mt-2 space-y-2.5 text-xs">
              {[
                ['Review', 'Slips open for checks and adjustments. Employees cannot see them yet.'],
                ['Approve & freeze', 'Figures lock and slips are released to employees.'],
                ['Disburse', 'Record the payment; loans and expense claims are settled.']
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-2.5">
                  <span className="w-5 h-5 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 grid place-items-center text-[10px] font-bold">{i + 1}</span>
                  <span>
                    <b className="text-slate-800 dark:text-slate-100">{t}</b>
                    <span className="block text-slate-500 dark:text-slate-400">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function PrePayrollAuditModal({ isOpen, onClose, onSuccess }) {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [step, setStep] = useState(1); // 1 = Audit Table, 2 = Confirmation
  const [expandedRow, setExpandedRow] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Reset modal state on opening
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setExpandedRow(null);
      setSearchQuery('');
    }
  }, [isOpen]);

  const { data: auditData, isLoading, isFetching, refetch } = useGetPrePayrollAuditQuery(
    { month: selectedMonth, year: selectedYear },
    { skip: !isOpen }
  );

  const [lockMonth, { isLoading: isLocking }] = useLockMonthMutation();
  const [generatePayrollRun, { isLoading: isGenerating }] = useGeneratePayrollRunMutation();

  const handleLockMonth = async () => {
    try {
      const padMonth = String(selectedMonth).padStart(2, '0');
      const yearMonth = `${selectedYear}-${padMonth}`;
      await lockMonth({
        yearMonth,
        notes: `Month attendance locked via Pre-Payroll Audit Console`
      }).unwrap();
      toast.success(`Attendance for ${yearMonth} locked successfully`);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to lock month attendance');
    }
  };

  if (!isOpen) return null;

  const audit = auditData?.data || {};
  const isMonthLocked = audit.isMonthLocked ?? false;
  const employees = audit.employees || [];
  const projectedTotals = audit.projectedTotals || {};

  const filteredEmployees = employees.filter((emp) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return (
      emp.name?.toLowerCase().includes(query) ||
      emp.employeeCode?.toLowerCase().includes(query) ||
      emp.department?.toLowerCase().includes(query)
    );
  });

  const toggleRow = (empId) => {
    setExpandedRow(expandedRow === empId ? null : empId);
  };

  const handleGenerate = async () => {
    try {
      const res = await generatePayrollRun({
        month: selectedMonth,
        year: selectedYear
      }).unwrap();

      toast.success(`Payroll Run for ${audit.yearMonth} created successfully!`);
      if (onSuccess) onSuccess(res.data?._id || res.data);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to generate payroll run');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
      <div className="relative w-full max-w-6xl bg-white dark:bg-[#111D17] rounded-2xl border border-slate-200 dark:border-[#1A3125] overflow-hidden flex flex-col h-[85vh] shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-[#1A3125] bg-slate-50/80 dark:bg-[#15241C]/60 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl border border-emerald-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Pre-Payroll Attendance & Leave Audit Console
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  Step {step} of 2: {step === 1 ? 'Readiness & Attendance Audit' : 'Confirm & Generate'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verify monthly lates, unpaid leaves, and approved overtime evidence before calculating financial liabilities.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1A3125] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        {step === 1 ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Cycle Selector & MonthLock Status Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-[#162820]/40 border border-slate-200 dark:border-[#1A3125]">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Target Cycle:</span>
                </div>
                <Select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#111D17] border border-slate-300 dark:border-[#1A3125] text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                >
                  {[
                    { m: 1, name: 'January' },
                    { m: 2, name: 'February' },
                    { m: 3, name: 'March' },
                    { m: 4, name: 'April' },
                    { m: 5, name: 'May' },
                    { m: 6, name: 'June' },
                    { m: 7, name: 'July' },
                    { m: 8, name: 'August' },
                    { m: 9, name: 'September' },
                    { m: 10, name: 'October' },
                    { m: 11, name: 'November' },
                    { m: 12, name: 'December' }
                  ].map((mo) => (
                    <option key={mo.m} value={mo.m}>
                      {mo.name}
                    </option>
                  ))}
                </Select>

                <Select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#111D17] border border-slate-300 dark:border-[#1A3125] text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                >
                  {[2024, 2025, 2026, 2027].map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Month Lock Guard Pill & Action */}
              <div className="flex items-center gap-2">
                {isMonthLocked ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    Month Attendance Frozen (Locked)
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      Attendance Unlocked
                    </span>
                    <button
                      type="button"
                      disabled={isLocking}
                      onClick={handleLockMonth}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50"
                      title="Lock attendance to enable payroll generation"
                    >
                      {isLocking ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>Lock Month Attendance</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Projected Financial Outflow Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125]">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Eligible Staff
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {audit.totalEligibleEmployees || 0} Employees
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125]">
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                  Projected Gross
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                  PKR {((projectedTotals.totalGrossPaisa || 0) / 100).toLocaleString('en-PK')}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125]">
                <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                  Approved Overtime Pay
                </p>
                <p className="text-xl font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                  +PKR {((projectedTotals.totalOvertimePaisa || 0) / 100).toLocaleString('en-PK')}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125]">
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                  Total Penalties & Taxes
                </p>
                <p className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
                  -PKR {((projectedTotals.totalDeductionsPaisa || 0) / 100).toLocaleString('en-PK')}
                </p>
              </div>
            </div>

            {/* Search & Counter Bar */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter by name, code, department..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-[#111D17] border border-slate-300 dark:border-[#1A3125] rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span>Showing {filteredEmployees.length} of {employees.length} employees</span>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">Click any row to expand evidence</span>
              </div>
            </div>

            {/* Audit Table */}
            {isLoading || isFetching ? (
              <div className="py-20 text-center space-y-3">
                <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Loading and calculating attendance audit records for {audit.yearMonth}...
                </p>
              </div>
            ) : filteredEmployees.length === 0 ? (
              <div className="py-16 text-center rounded-xl border border-dashed border-slate-200 dark:border-[#1A3125] p-6">
                <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No active employees found</p>
                <p className="text-xs text-slate-500 mt-1">Please ensure employees have active salary structures assigned.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-[#1A3125] overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1A3125] bg-slate-100/70 dark:bg-[#162820]/70 text-slate-600 dark:text-slate-300 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-3">Base Gross</th>
                      <th className="py-3 px-3 text-center">Present / Absent</th>
                      <th className="py-3 px-3 text-center">Late Arrivals</th>
                      <th className="py-3 px-3 text-center">Unpaid Leaves</th>
                      <th className="py-3 px-3 text-center">Approved OT</th>
                      <th className="py-3 px-4 text-right">Projected Net</th>
                      <th className="py-3 px-2 text-center w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                    {filteredEmployees.map((emp) => {
                      const isExpanded = expandedRow === emp.employeeId;
                      return (
                        <React.Fragment key={emp.employeeId}>
                          <tr
                            onClick={() => toggleRow(emp.employeeId)}
                            className={`cursor-pointer transition-colors ${
                              isExpanded
                                ? 'bg-emerald-50/40 dark:bg-[#162820]/60'
                                : 'hover:bg-slate-50 dark:hover:bg-[#14231B]'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center justify-center flex-shrink-0">
                                  {emp.name?.slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-slate-900 dark:text-white truncate">
                                      {emp.name}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 rounded">
                                      {emp.employeeCode}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                    {emp.designation} • {emp.department}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3 font-semibold text-slate-700 dark:text-slate-200">
                              PKR {(emp.baseGrossPaisa / 100).toLocaleString('en-PK')}
                            </td>

                            <td className="py-3 px-3 text-center">
                              <span className="inline-flex items-center gap-1 font-medium">
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{emp.presentDays}d</span>
                                <span className="text-slate-300">/</span>
                                <span className={emp.absentDays > 0 ? 'text-rose-600 font-bold' : 'text-slate-400'}>
                                  {emp.absentDays}d
                                </span>
                              </span>
                            </td>

                            {/* Late arrivals badge */}
                            <td className="py-3 px-3 text-center">
                              {emp.lateCount > 0 ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    emp.latePenaltyDays > 0
                                      ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                                  }`}
                                  title={emp.latePenaltyDays > 0 ? `${emp.latePenaltyDays} day gross cut applied` : 'Within grace period'}
                                >
                                  {emp.lateCount} lates
                                  {emp.latePenaltyDays > 0 && ` (-${emp.latePenaltyDays}d)`}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">0 (Punctual)</span>
                              )}
                            </td>

                            {/* Unpaid leaves badge */}
                            <td className="py-3 px-3 text-center">
                              {emp.unpaidLeaveDays > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                                  {emp.unpaidLeaveDays} days LWP
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">0</span>
                              )}
                            </td>

                            {/* Approved Overtime badge */}
                            <td className="py-3 px-3 text-center">
                              {emp.overtimeHours > 0 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800">
                                  +{emp.overtimeHours} hrs
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">0</span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-right font-bold text-slate-900 dark:text-white">
                              PKR {(emp.projectedNetPaisa / 100).toLocaleString('en-PK')}
                            </td>

                            <td className="py-3 px-2 text-center text-slate-400">
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </td>
                          </tr>

                          {/* Expandable Evidence Detail Card */}
                          {isExpanded && (
                            <tr className="bg-slate-50/80 dark:bg-[#14231B] border-b border-slate-200 dark:border-[#1A3125]">
                              <td colSpan={8} className="p-4 sm:p-5">
                                <div className="space-y-4">
                                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1A3125] pb-2">
                                    <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                      <FileText className="w-4 h-4 text-emerald-500" />
                                      Detailed Attendance Evidence & Calculation Factors: {emp.name}
                                    </h4>
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Base Gross: PKR {(emp.baseGrossPaisa / 100).toLocaleString()} • EOBI: -PKR {(emp.eobiPaisa / 100).toLocaleString()} • Tax: -PKR {(emp.taxWithheldPaisa / 100).toLocaleString()}
                                      {emp.expenseReimbursementPaisa > 0 && (
                                        <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-1">
                                          • Expenses: +PKR {(emp.expenseReimbursementPaisa / 100).toLocaleString()}
                                        </span>
                                      )}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    {/* 1. Late Arrivals List */}
                                    <div className="p-3 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125] space-y-2">
                                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                                        <span className="flex items-center gap-1.5">
                                          <Clock className="w-3.5 h-3.5 text-amber-500" />
                                          Late Punches ({emp.lateCount})
                                        </span>
                                        {emp.latePenaltyDays > 0 ? (
                                          <span className="text-[10px] text-rose-600 font-bold">
                                            -PKR {(emp.latePenaltyPaisa / 100).toLocaleString()}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-slate-400 font-normal">Grace: 0 Cut</span>
                                        )}
                                      </div>
                                      {emp.auditBreakdown?.lates?.length > 0 ? (
                                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                          {emp.auditBreakdown.lates.map((lt, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-slate-50 dark:bg-[#162820]">
                                              <span className="font-semibold text-slate-700 dark:text-slate-300">{lt.date}</span>
                                              <span className="text-slate-500">Punch: {lt.checkIn} ({lt.minutesLate}m late)</span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-slate-400 italic">No late punches recorded this month.</p>
                                      )}
                                    </div>

                                    {/* 2. Unpaid Leaves (LWP) List */}
                                    <div className="p-3 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125] space-y-2">
                                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                                        <span className="flex items-center gap-1.5">
                                          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                                          Unpaid Leaves ({emp.unpaidLeaveDays}d)
                                        </span>
                                        {emp.unpaidLeaveDays > 0 && (
                                          <span className="text-[10px] text-rose-600 font-bold">
                                            -PKR {(emp.unpaidLeavePaisa / 100).toLocaleString()}
                                          </span>
                                        )}
                                      </div>
                                      {emp.auditBreakdown?.unpaidLeaves?.length > 0 ? (
                                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                          {emp.auditBreakdown.unpaidLeaves.map((ul, idx) => (
                                            <div key={idx} className="p-1.5 rounded bg-slate-50 dark:bg-[#162820] text-[11px] space-y-0.5">
                                              <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-300">
                                                <span>{ul.startDate} to {ul.endDate}</span>
                                                <span className="text-rose-600">{ul.days} days</span>
                                              </div>
                                              <p className="text-[10px] text-slate-400 italic truncate">{ul.reason}</p>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-slate-400 italic">Zero unpaid leave days in this cycle.</p>
                                      )}
                                    </div>

                                    {/* 3. Approved Overtime List */}
                                    <div className="p-3 rounded-xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125] space-y-2">
                                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                                        <span className="flex items-center gap-1.5">
                                          <TrendingUp className="w-3.5 h-3.5 text-indigo-500" />
                                          Approved Overtime ({emp.overtimeHours}h)
                                        </span>
                                        {emp.overtimeHours > 0 && (
                                          <span className="text-[10px] text-indigo-600 font-bold">
                                            +PKR {(emp.overtimePayPaisa / 100).toLocaleString()}
                                          </span>
                                        )}
                                      </div>
                                      {emp.auditBreakdown?.approvedOvertime?.length > 0 ? (
                                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                                          {emp.auditBreakdown.approvedOvertime.map((ot, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-slate-50 dark:bg-[#162820]">
                                              <span className="font-semibold text-slate-700 dark:text-slate-300">{ot.date}</span>
                                              <span className="text-indigo-600 font-medium">+{ot.hours}h (+PKR {(ot.payPaisa / 100).toLocaleString()})</span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-slate-400 italic">No approved overtime this month.</p>
                                      )}
                                    </div>

                                    {/* 5. Loans & Salary Advances (If Any) */}
                                    {emp.loanDeductionPaisa > 0 && (
                                      <div className="p-3 rounded-xl bg-amber-50/50 dark:bg-[#1f2619] border border-amber-200 dark:border-amber-800 space-y-2 md:col-span-3">
                                        <div className="flex items-center justify-between text-xs font-bold text-amber-800 dark:text-amber-300">
                                          <span className="flex items-center gap-1.5">
                                            <CreditCard className="w-3.5 h-3.5 text-amber-500" />
                                            Scheduled Loan & Advance Deductions (-PKR {(emp.loanDeductionPaisa / 100).toLocaleString()})
                                          </span>
                                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Scheduled Recovery</span>
                                        </div>
                                        <div className="space-y-1">
                                          {(emp.auditBreakdown?.loans || emp.loanRecoveries || []).map((loan, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-white dark:bg-[#111D17]">
                                              <span className="text-slate-700 dark:text-slate-300">
                                                {loan.type === 'advance' ? 'Salary Advance' : 'Company Loan'} ({loan.loanId}) • Inst. {loan.installmentNumber} of {loan.totalTenure}
                                              </span>
                                              <span className="text-rose-600 font-bold">-PKR {(loan.amountPaisa / 100).toLocaleString()}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* 4. Leave Encashment (If Any) */}
                                    {emp.encashmentPayPaisa > 0 && (
                                      <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-[#162820] border border-emerald-200 dark:border-emerald-800 space-y-2 md:col-span-3">
                                        <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                          <span className="flex items-center gap-1.5">
                                            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                                            Approved Leave Encashments (+PKR {(emp.encashmentPayPaisa / 100).toLocaleString()})
                                          </span>
                                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Included in Gross</span>
                                        </div>
                                        <div className="space-y-1">
                                          {(emp.auditBreakdown?.encashments || []).map((enc, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-white dark:bg-[#111D17]">
                                              <span className="text-slate-700 dark:text-slate-300">Encashment of {enc.days} annual leave days</span>
                                              <span className="text-emerald-600 font-bold">+PKR {(enc.amountPaisa / 100).toLocaleString()}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* 5. Approved Expenses Queued for Payroll (If Any) */}
                                    {emp.expenseReimbursementPaisa > 0 && (
                                      <div className="p-3 rounded-xl bg-emerald-500/10 dark:bg-[#162820] border border-emerald-500/20 dark:border-emerald-800/40 space-y-2 md:col-span-3">
                                        <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                          <span className="flex items-center gap-1.5">
                                            <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                                            Approved Expenses Queued for Payroll (+PKR {(emp.expenseReimbursementPaisa / 100).toLocaleString()})
                                          </span>
                                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Attached to Salary (Non-taxable)</span>
                                        </div>
                                        <div className="space-y-1">
                                          {(emp.expensesBreakdown || emp.auditBreakdown?.expenses || []).map((expItem, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded bg-white dark:bg-[#111D17] border border-emerald-500/10">
                                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                                {expItem.category} <span className="font-mono text-slate-400 dark:text-slate-500">({expItem.claimNumber})</span>
                                              </span>
                                              <span className="text-emerald-600 font-mono font-bold">
                                                +PKR {(expItem.amountPaisa / 100).toLocaleString()}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <RunConfirmation audit={audit} employees={employees} totals={projectedTotals} />
        )}

        {/* Modal Footer Controls */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-[#1A3125] bg-slate-50/80 dark:bg-[#15241C]/60 flex-shrink-0">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A3125] transition-colors"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                {!isMonthLocked && (
                  <button
                    type="button"
                    disabled={isLocking}
                    onClick={handleLockMonth}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isLocking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                    <span>Freeze & Lock Month</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!isMonthLocked || employees.length === 0 || isLoading || isFetching}
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold rounded-xl bg-[#00C471] hover:bg-[#049856] text-white shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title={!isMonthLocked ? 'Please lock attendance for this month first' : 'Proceed to confirmation'}
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A3125] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Audit</span>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold rounded-xl bg-[#00C471] hover:bg-[#049856] text-white shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Calculating payroll…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate payroll run</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
