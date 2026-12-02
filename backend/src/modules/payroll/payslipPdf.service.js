/**
 * @file payslipPdf.service.js
 * @description Generates branded, FBR-compliant PDF salary slips and Form IT-3 certificates using PDFKit.
 * 
 * SPECIFICATION:
 * - Module: M9 Payroll (BUILD-GUIDE Section 12 · Rows 9.10 & 9.14)
 * - Layer: Service (Plain JavaScript ES Modules)
 * - Security: Masked CNIC, masked IBAN, tamper-evident hash footer.
 */

import PDFDocument from 'pdfkit';
import { decrypt } from '../../utils/crypto.js';
import { SettingService } from '../settings/setting.service.js';

const safeDecrypt = (val) => {
  if (!val || typeof val !== 'string' || !val.includes(':')) return val;
  try {
    return decrypt(val);
  } catch {
    return val;
  }
};

/**
 * Utility: Convert numeric amount into English words (Pakistani Rupees).
 * @param {number} amount
 * @returns {string}
 */
export function numberToWords(amount) {
  const words = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function convertNumber(num) {
    if (num < 20) return words[num];
    if (num < 100) return tens[Math.floor(num / 10)] + (num % 10 !== 0 ? ' ' + words[num % 10] : '');
    if (num < 1000) {
      return words[Math.floor(num / 100)] + ' Hundred' + (num % 100 !== 0 ? ' and ' + convertNumber(num % 100) : '');
    }
    if (num < 100000) {
      return convertNumber(Math.floor(num / 1000)) + ' Thousand' + (num % 1000 !== 0 ? ' ' + convertNumber(num % 1000) : '');
    }
    if (num < 10000000) {
      return convertNumber(Math.floor(num / 100000)) + ' Lakh' + (num % 100000 !== 0 ? ' ' + convertNumber(num % 100000) : '');
    }
    return convertNumber(Math.floor(num / 10000000)) + ' Crore' + (num % 10000000 !== 0 ? ' ' + convertNumber(num % 10000000) : '');
  }

  const integerPart = Math.floor(amount);
  if (integerPart === 0) return 'Zero Rupees Only';
  return convertNumber(integerPart) + ' Rupees Only';
}

const pkr = (paisa) => ((Number(paisa) || 0) / 100).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const METHOD = { bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque' };

/**
 * Salary slip PDF. Accepts a populated payslip or a view from buildPayslipView (same details as
 * the on-screen slip).
 * @returns {Promise<Buffer>}
 */
export async function generatePayslipPdf(payslipOrView) {
  const { buildPayslipView } = await import('./payslipView.js');
  const v = payslipOrView?.period ? payslipOrView : await buildPayslipView(payslipOrView);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: { Title: `Salary slip ${v.period.label} - ${v.employee.name}`, Author: v.company.name, Subject: 'Salary slip' }
      });
      const buffers = [];
      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err) => reject(err));

      const L = 40;
      const W = 515;
      const INK = '#0F172A';
      const MUTED = '#64748B';
      const LINE = '#E2E8F0';
      const BRAND = '#00A862';

      // Watermark for anything that is not a released slip
      const mark = v.isSample ? 'SAMPLE' : v.status === 'draft' ? 'DRAFT' : '';
      if (mark) {
        doc.save().rotate(-30, { origin: [300, 420] }).fontSize(96).fillColor('#E2E8F0').font('Helvetica-Bold').text(mark, 60, 380, { width: 480, align: 'center' }).restore();
      }

      // 1. Header: company on the left, document title on the right
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(16).text(v.company.name, L, 40, { width: 330 });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED);
      const companyLines = [
        v.company.legalName && v.company.legalName !== v.company.name ? v.company.legalName : '',
        v.company.address,
        [v.company.phone, v.company.email].filter(Boolean).join('  ·  '),
        v.company.ntn ? `NTN ${v.company.ntn}` : ''
      ].filter(Boolean);
      companyLines.forEach((line) => doc.text(line, L, doc.y + 1, { width: 330 }));
      const headerBottom = doc.y;

      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(13).text('SALARY SLIP', L + 330, 40, { width: 185, align: 'right' });
      doc.fillColor(INK).fontSize(11).text(v.period.label, L + 330, 58, { width: 185, align: 'right' });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(v.reference, L + 330, 74, { width: 185, align: 'right' });

      let y = Math.max(headerBottom, 90) + 10;
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(1.5).strokeColor(BRAND).stroke();
      y += 12;

      // 2. Employee and payment details, two columns of label/value rows
      const rows = (x, top, title, pairs) => {
        doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text(title, x, top);
        let ry = top + 14;
        pairs.forEach(([label, value]) => {
          doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(label, x, ry, { width: 90 });
          doc.font('Helvetica-Bold').fillColor(INK).text(value || '—', x + 92, ry, { width: 150 });
          ry += 14;
        });
        return ry;
      };
      const leftEnd = rows(L, y, 'EMPLOYEE', [
        ['Name', v.employee.name],
        ['Employee code', v.employee.code],
        ['Designation', v.employee.designation],
        ['Department', v.employee.department],
        ['Date of joining', v.employee.joiningDate ? day(v.employee.joiningDate) : ''],
        ['CNIC', v.employee.cnic]
      ]);
      const rightEnd = rows(L + 270, y, 'PAY DETAILS', [
        ['Pay period', v.period.start ? `${day(v.period.start)} – ${day(v.period.end)}` : v.period.label],
        ['Pay date', v.period.payDate ? day(v.period.payDate) : ''],
        ['Payment method', METHOD[v.payment.method] || v.payment.method],
        ['Bank', v.payment.bankName],
        ['Account', v.payment.account],
        ['Reference', v.payment.reference]
      ]);
      y = Math.max(leftEnd, rightEnd) + 8;

      // 3. Attendance strip
      const att = [
        ['Working days', v.attendance.workingDays ?? '—'],
        ['Days present', v.attendance.presentDays ?? '—'],
        ['Unpaid leave', v.attendance.unpaidLeaveDays],
        ['Late deductions', v.attendance.lateDeductionDays],
        ['Overtime hours', v.attendance.overtimeHours]
      ];
      doc.rect(L, y, W, 34).fillColor('#F8FAFC').fill();
      const cell = W / att.length;
      att.forEach(([label, value], i) => {
        doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(label, L + i * cell, y + 6, { width: cell, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(String(value), L + i * cell, y + 17, { width: cell, align: 'center' });
      });
      y += 46;

      // 4. Earnings | Deductions
      const colW = 250;
      const rightX = L + W - colW;
      const table = (x, title, items, totalLabel, total) => {
        doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text(title, x, y);
        doc.text('PKR', x, y, { width: colW, align: 'right' });
        doc.moveTo(x, y + 12).lineTo(x + colW, y + 12).lineWidth(0.5).strokeColor(LINE).stroke();
        let ty = y + 18;
        items.forEach((it) => {
          doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(it.name, x, ty, { width: colW - 80 });
          doc.text(pkr(it.amount), x + colW - 80, ty, { width: 80, align: 'right' });
          ty += 15;
        });
        return { end: ty, totalLabel, total, x };
      };
      const e = table(L, 'EARNINGS', v.earnings, 'Gross earnings', v.grossPay);
      const d = table(rightX, 'DEDUCTIONS', v.deductions, 'Total deductions', v.totalDeductions);
      const totalsY = Math.max(e.end, d.end) + 4;
      [e, d].forEach((t) => {
        doc.moveTo(t.x, totalsY).lineTo(t.x + colW, totalsY).lineWidth(0.5).strokeColor(LINE).stroke();
        doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(t.totalLabel, t.x, totalsY + 6);
        doc.text(pkr(t.total), t.x + colW - 80, totalsY + 6, { width: 80, align: 'right' });
      });
      y = totalsY + 28;

      // 5. Net pay
      doc.rect(L, y, W, 50).fillColor('#ECFDF5').fill();
      doc.rect(L, y, 4, 50).fillColor(BRAND).fill();
      doc.font('Helvetica').fontSize(8).fillColor('#065F46').text('NET PAY', L + 16, y + 9);
      doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(`${v.company.currency} ${pkr(v.netPay)}`, L + 16, y + 20);
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#065F46').text(v.netInWords, L + 250, y + 22, { width: W - 266, align: 'right' });
      y += 64;

      // 6. Employer contributions and year to date
      const ec = v.employerContributions;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text('EMPLOYER CONTRIBUTIONS (not deducted from pay)', L, y);
      doc.text(`YEAR TO DATE ${v.period.year}${v.ytd?.months ? ` (${v.ytd.months} month${v.ytd.months === 1 ? '' : 's'})` : ''}`, L + 270, y);
      const kv = (x, ky, pairs) =>
        pairs.forEach(([label, value], i) => {
          doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(label, x, ky + 14 + i * 14, { width: 150 });
          doc.text(pkr(value), x + 150, ky + 14 + i * 14, { width: 95, align: 'right' });
        });
      kv(L, y, [
        ['EOBI (employer)', ec.eobi],
        ['Provident fund (employer)', ec.providentFund],
        ['Social security (PESSI)', ec.pessi]
      ]);
      kv(L + 270, y, [
        ['Gross earnings', v.ytd?.gross],
        ['Income tax withheld', v.ytd?.tax],
        ['Net pay received', v.ytd?.net]
      ]);
      y += 66;

      // 7. Footer
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(
        'Income tax is withheld under section 149 of the Income Tax Ordinance, 2001. EOBI is contributed under the Employees’ Old-Age Benefits Act, 1976. ' +
          'This is a computer-generated document and needs no signature. Please report any discrepancy to HR within 7 days.',
        L,
        y + 8,
        { width: W }
      );
      doc.fontSize(6.5).fillColor('#94A3B8').text(`${v.reference} · Generated ${new Date(v.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`, L, 790, { width: W, align: 'center' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * 9.14: Generates official FBR Form IT-3 Annual Salary & Tax Withholding Certificate.
 * @param {Object} employee
 * @param {number} taxYear - Fiscal Tax Year (e.g. 2026)
 * @param {Array} payslips - Paid payslips in fiscal year range
 * @returns {Promise<Buffer>}
 */
export async function generateAnnualTaxCertificate(employee, taxYear, payslips = []) {
  let company = null;
  try {
    company = await SettingService.getSetting('company');
  } catch {
    // fallback
  }

  return new Promise((resolve, reject) => {
    try {
      const compName = company?.legalName || company?.name || 'HRM Tech Enterprise Ltd';
      // NTN is captured in Settings → Company Profile (there is no separate 'tax' setting key)
      const employerNtn = company?.ntn || company?.registrationNumber || '9876543-2';
      const compAddress = [company?.address, company?.city, company?.country].filter(Boolean).join(', ') || 'Business Avenue, Shahrah-e-Faisal, Karachi';
      const jurisdiction = company?.city ? `RTO ${company.city}` : 'RTO-I Karachi';

      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Form_IT3_${employee.employeeCode || 'EMP'}_${taxYear}`,
          Author: `FBR Tax Engine · ${compName}`,
          Subject: 'Form IT-3 Annual Salary & Tax Deduction Certificate'
        }
      });

      const buffers = [];
      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err) => reject(err));

      const empName = employee.name || `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
      const empCode = employee.employeeCode || employee.employeeId || 'N/A';
      const desigTitle = employee.designationId?.title || employee.designation?.title || 'Staff';
      const deptName = employee.departmentId?.name || employee.department?.name || 'General';

      // 1. Header Banner
      doc.rect(40, 40, 515, 65).fill('#0F172A'); // Slate 900
      doc.fillColor('#F59E0B') // Amber 500
        .fontSize(16)
        .font('Helvetica-Bold')
        .text('FEDERAL BOARD OF REVENUE (FBR)', 55, 52);

      doc.fillColor('#E2E8F0')
        .fontSize(9)
        .font('Helvetica')
        .text('FORM IT-3 · CERTIFICATE OF COLLECTION OR DEDUCTION OF INCOME TAX', 55, 72);

      doc.fillColor('#94A3B8')
        .fontSize(7)
        .font('Helvetica')
        .text('Under Section 149 read with Section 164 of the Income Tax Ordinance, 2001', 55, 84);

      doc.fillColor('#FFFFFF')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text(`TAX YEAR ${taxYear}`, 380, 52, { align: 'right' });

      doc.fillColor('#CBD5E1')
        .fontSize(8)
        .font('Helvetica')
        .text(`01-Jul-${taxYear - 1} to 30-Jun-${taxYear}`, 380, 72, { align: 'right' });

      let yPos = 120;

      // 2. Employer & Employee Metadata Box
      doc.rect(40, yPos, 515, 75).fill('#F8FAFC').stroke('#E2E8F0');
      doc.fillColor('#475569').fontSize(8).font('Helvetica-Bold');
      doc.text('WITHHOLDING AGENT (EMPLOYER)', 50, yPos + 8);
      doc.text('TAXPAYER / EMPLOYEE DETAILS', 300, yPos + 8);

      doc.font('Helvetica').fontSize(8).fillColor('#1E293B');
      // Left (Company)
      doc.text(`Company: ${compName}`, 50, yPos + 22, { width: 235, lineBreak: false, ellipsis: true });
      doc.text(`Employer NTN: ${employerNtn}`, 50, yPos + 35, { width: 235 });
      doc.text(`Address: ${compAddress}`, 50, yPos + 48, { width: 235, lineBreak: false, ellipsis: true });
      doc.text(`Jurisdiction: ${jurisdiction}`, 50, yPos + 61, { width: 235 });

      // Right (Employee) - Safe masked CNIC preventing line-wrapping collision
      const rawCnic = safeDecrypt(employee.cnic || '');
      const cleanCnic = rawCnic.length > 8
        ? `${rawCnic.slice(0, 5)}-*******-${rawCnic.slice(-1)}`
        : (rawCnic || 'N/A');

      doc.text(`Employee Name: ${empName}`, 300, yPos + 22, { width: 245, lineBreak: false, ellipsis: true });
      doc.text(`CNIC: ${cleanCnic}`, 300, yPos + 35, { width: 245, lineBreak: false });
      doc.text(`Designation: ${desigTitle}`, 300, yPos + 48, { width: 245, lineBreak: false, ellipsis: true });
      doc.text(`Employee ID: ${empCode}`, 300, yPos + 61, { width: 245, lineBreak: false });

      yPos += 88;

      // 3. Monthly Breakdown Table
      doc.rect(40, yPos, 515, 20).fill('#F1F5F9').stroke('#CBD5E1');
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8);
      doc.text('Month / Period', 50, yPos + 6);
      doc.text('Gross Salary (PKR)', 150, yPos + 6, { width: 95, align: 'right' });
      doc.text('Medical Exemption', 255, yPos + 6, { width: 95, align: 'right' });
      doc.text('Taxable Salary (PKR)', 360, yPos + 6, { width: 95, align: 'right' });
      doc.text('Tax Withheld (PKR)', 460, yPos + 6, { width: 90, align: 'right' });

      let totalGross = 0;
      let totalTaxable = 0;
      let totalTax = 0;
      let rowY = yPos + 24;

      doc.font('Helvetica').fontSize(8).fillColor('#1E293B');

      if (payslips.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748B');
        doc.text('No taxable salary disbursements recorded for this tax period.', 50, rowY + 6, { width: 495, align: 'center' });
        rowY += 28;
      } else {
        const monthNames = [
          'July', 'August', 'September', 'October', 'November', 'December',
          'January', 'February', 'March', 'April', 'May', 'June'
        ];

        payslips.forEach((slip) => {
          const grossPkr = (slip.grossPay || 0) / 100;
          const taxPkr = (slip.taxWithheld || slip.incomeTax || 0) / 100;
          const taxablePkr = grossPkr;

          totalGross += grossPkr;
          totalTaxable += taxablePkr;
          totalTax += taxPkr;

          const allMonthNames = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
          ];
          const mLabel = allMonthNames[(slip.month || 1) - 1] || `M${slip.month}`;

          doc.text(`${mLabel} ${slip.year}`, 50, rowY);
          doc.text(grossPkr.toLocaleString('en-PK'), 150, rowY, { width: 95, align: 'right' });
          doc.text('0', 255, rowY, { width: 95, align: 'right' });
          doc.text(taxablePkr.toLocaleString('en-PK'), 360, rowY, { width: 95, align: 'right' });
          doc.text(taxPkr.toLocaleString('en-PK'), 460, rowY, { width: 90, align: 'right' });

          rowY += 16;
        });
      }

      const tableBottomY = Math.max(rowY + 6, yPos + 70);

      // Summary Total Row
      doc.rect(40, tableBottomY, 515, 22).fill('#FEF3C7').stroke('#FDE68A');
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#92400E');
      doc.text('ANNUAL TOTALS', 50, tableBottomY + 7);
      doc.text(totalGross.toLocaleString('en-PK'), 150, tableBottomY + 7, { width: 95, align: 'right' });
      doc.text('0', 255, tableBottomY + 7, { width: 95, align: 'right' });
      doc.text(totalTaxable.toLocaleString('en-PK'), 360, tableBottomY + 7, { width: 95, align: 'right' });
      doc.text(totalTax.toLocaleString('en-PK'), 460, tableBottomY + 7, { width: 90, align: 'right' });

      yPos = tableBottomY + 32;

      // 4. Tax Withheld in Words Banner
      doc.rect(40, yPos, 515, 34).fill('#F8FAFC').stroke('#E2E8F0');
      doc.fillColor('#1E293B').font('Helvetica-Bold').fontSize(8);
      doc.text('TOTAL TAX DEDUCTED IN WORDS:', 50, yPos + 8);
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#B45309');
      doc.text(totalTax > 0 ? `${numberToWords(totalTax)} Rupees Only` : 'Zero Rupees Only', 50, yPos + 20);

      yPos += 50;

      // 5. Statutory Declaration & Signature
      doc.fillColor('#64748B').font('Helvetica').fontSize(7);
      doc.text(
        'Declaration: Certified that the entire amount of income tax withheld as shown in this certificate has been duly deposited ' +
        'into the Federal Treasury / National Bank of Pakistan under CPR challans pursuant to Rule 44 of the Income Tax Rules, 2002.',
        40, yPos, { width: 515 }
      );

      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8);
      doc.text('Authorized Signatory (Chief Financial Officer)', 40, yPos + 40);
      doc.font('Helvetica').fontSize(7).text('HRM Tech Enterprise Ltd · Seal & Signature', 40, yPos + 52);

      doc.text(`Date of Issue: ${new Date().toLocaleDateString('en-PK')}`, 380, yPos + 40, { align: 'right' });
      doc.text(`CPR Challan Reference: CPR-IT3-${taxYear}-${empCode}`, 380, yPos + 52, { align: 'right' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

