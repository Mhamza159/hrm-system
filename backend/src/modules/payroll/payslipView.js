/**
 * @file payslipView.js
 * @description One normalized "salary slip document" built from a payslip, used by the JSON
 * endpoint, the PDF and the sample template, so all three always show the same details.
 * Sensitive identifiers (CNIC, bank account) only ever leave this module masked.
 */

import { Payslip } from '../../models/payslip.model.js';
import { PayrollRun } from '../../models/payrollRun.model.js';
import { SettingService } from '../settings/setting.service.js';
import { decrypt } from '../../utils/crypto.js';
import { numberToWords } from './payslipPdf.service.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const safeDecrypt = (val) => {
  if (!val || typeof val !== 'string' || !val.includes(':')) return val || '';
  try {
    return decrypt(val);
  } catch {
    return '';
  }
};

export const maskCnic = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length === 13 ? `${digits.slice(0, 5)}-*******-${digits.slice(-1)}` : '';
};

export const maskAccount = (raw) => {
  const clean = String(raw || '').replace(/\s/g, '');
  return clean.length >= 4 ? `•••• ${clean.slice(-4)}` : '';
};

export const companyBlock = (c = {}) => ({
  name: c.name || 'Company',
  legalName: c.legalName || c.name || '',
  address: [c.address, c.city, c.state, c.postalCode, c.country].filter(Boolean).join(', '),
  phone: c.phone || '',
  email: c.email || '',
  website: c.website || '',
  ntn: c.ntn || '',
  logoUrl: c.logoUrl || '',
  currency: c.currency || 'PKR'
});

/**
 * @param {Object} slip  Payslip (lean or doc) with employeeId populated (department, designation)
 * @param {Object} [opts] { company, run } to skip lookups (sample template passes both)
 */
export async function buildPayslipView(slip, opts = {}) {
  const s = slip.toObject ? slip.toObject() : slip;
  const emp = s.employeeId && typeof s.employeeId === 'object' ? s.employeeId : {};
  const company = opts.company || (await SettingService.getSetting('company').catch(() => null)) || {};
  const run =
    opts.run ||
    (s.payrollRunId && typeof s.payrollRunId === 'object' && s.payrollRunId.month
      ? s.payrollRunId
      : await PayrollRun.findById(s.payrollRunId).select('cycleStartDate cycleEndDate payDate paidAt paymentMethod disbursementReference status').lean());

  // Year to date: every released slip of this employee in this calendar year up to this month
  let ytd = opts.ytd;
  if (!ytd && emp._id) {
    const [agg] = await Payslip.aggregate([
      { $match: { employeeId: emp._id, year: s.year, month: { $lte: s.month }, status: { $in: ['approved', 'paid'] }, isDeleted: { $ne: true } } },
      { $group: { _id: null, gross: { $sum: '$grossPay' }, tax: { $sum: '$taxWithheld' }, net: { $sum: '$netPay' }, months: { $sum: 1 } } }
    ]);
    ytd = { gross: agg?.gross || 0, tax: agg?.tax || 0, net: agg?.net || 0, months: agg?.months || 0 };
  }

  const code = emp.employeeCode || emp.employeeId || '';
  const bank = emp.bankDetails || {};
  // Both models default the method to cash, so it only means something once the run is paid
  const method = run?.paidAt ? run.paymentMethod || s.paymentMethod : bank.iban || bank.accountNumber ? 'bank_transfer' : 'cash';
  const att = s.attendanceSummary || {};

  return {
    _id: s._id,
    reference: `PS-${s.year}${String(s.month).padStart(2, '0')}-${code || String(s._id).slice(-6)}`,
    status: s.status,
    isSample: Boolean(opts.isSample),
    period: {
      month: s.month,
      year: s.year,
      label: `${MONTHS[(s.month || 1) - 1]} ${s.year}`,
      start: run?.cycleStartDate || null,
      end: run?.cycleEndDate || null,
      payDate: run?.paidAt || run?.payDate || null
    },
    company: companyBlock(company),
    employee: {
      name: emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || 'Employee',
      code,
      designation: emp.designationId?.title || '',
      department: emp.departmentId?.name || '',
      joiningDate: emp.joiningDate || null,
      cnic: maskCnic(safeDecrypt(emp.cnic)),
      email: emp.email || ''
    },
    payment: {
      method,
      bankName: method === 'bank_transfer' ? bank.bankName || s.bankName || '' : '',
      account: method === 'bank_transfer' ? maskAccount(safeDecrypt(bank.iban) || safeDecrypt(bank.accountNumber) || s.iban || s.accountNumber) : '',
      paidAt: run?.paidAt || null,
      reference: run?.disbursementReference || ''
    },
    attendance: {
      workingDays: att.workingDays ?? null,
      presentDays: att.presentDays ?? null,
      unpaidLeaveDays: s.unpaidLeaveDays || att.unpaidLeaves || 0,
      lateDeductionDays: s.lateDeductionDays || 0,
      overtimeHours: s.overtimeHours || att.overtimeHours || 0
    },
    earnings: (s.earnings || []).map(({ name, category, amount, description }) => ({ name, category, amount, description })),
    deductions: (s.deductions || []).map(({ name, category, amount, description }) => ({ name, category, amount, description })),
    grossPay: s.grossPay || 0,
    totalDeductions: s.totalDeductions || 0,
    netPay: s.netPay || 0,
    netInWords: numberToWords(Math.floor((s.netPay || 0) / 100)),
    employerContributions: {
      eobi: s.eobiEmployer || 0,
      providentFund: s.providentFundEmployer || 0,
      pessi: s.pessiAmount || 0
    },
    ytd,
    generatedAt: new Date()
  };
}

/** A realistic sample slip for the template preview, with the real company profile. */
export async function buildSamplePayslipView() {
  const company = (await SettingService.getSetting('company').catch(() => null)) || {};
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const P = (pkr) => pkr * 100;
  const earnings = [
    { name: 'Basic Salary', category: 'basic', amount: P(90000) },
    { name: 'House Rent Allowance', category: 'house_rent', amount: P(40500) },
    { name: 'Medical Allowance', category: 'medical', amount: P(9000) },
    { name: 'Conveyance Allowance', category: 'conveyance', amount: P(6000) },
    { name: 'Overtime Pay (6 hrs)', category: 'overtime', amount: P(3375) }
  ];
  const deductions = [
    { name: 'Income Tax (FBR)', category: 'tax', amount: P(6420) },
    { name: 'EOBI (Employee 1%)', category: 'eobi', amount: P(370) },
    { name: 'Provident Fund (5% of basic)', category: 'provident_fund', amount: P(4500) },
    { name: 'Loan Installment (LN-0042)', category: 'loan_installment', amount: P(5000) }
  ];
  const grossPay = earnings.reduce((a, e) => a + e.amount, 0);
  const totalDeductions = deductions.reduce((a, d) => a + d.amount, 0);
  return buildPayslipView(
    {
      _id: 'SAMPLE',
      month,
      year,
      status: 'paid',
      employeeId: {
        name: 'Ayesha Khan',
        employeeCode: 'EMP-0001',
        designationId: { title: 'Senior Software Engineer' },
        departmentId: { name: 'Engineering' },
        joiningDate: new Date(year - 2, 2, 1),
        cnic: '3520212345671',
        bankDetails: { bankName: 'Meezan Bank', iban: 'PK36MEZN0000001234567890' }
      },
      earnings,
      deductions,
      grossPay,
      totalDeductions,
      netPay: grossPay - totalDeductions,
      eobiEmployer: P(1850),
      providentFundEmployer: P(4500),
      overtimeHours: 6,
      attendanceSummary: { workingDays: 22, presentDays: 21, unpaidLeaves: 0 }
    },
    {
      company,
      isSample: true,
      run: {
        cycleStartDate: new Date(year, month - 1, 1),
        cycleEndDate: new Date(year, month, 0),
        payDate: new Date(year, month, 1),
        paidAt: new Date(year, month, 1),
        paymentMethod: 'bank_transfer',
        disbursementReference: 'IBFT-SAMPLE-0001'
      },
      ytd: { gross: grossPay * month, tax: P(6420) * month, net: (grossPay - totalDeductions) * month, months: month }
    }
  );
}
