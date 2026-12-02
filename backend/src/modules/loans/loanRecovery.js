/**
 * @file loanRecovery.js
 * @description How payroll recovers loans and pays out payroll-credited loans. One place, used by the
 * payroll processor, the pre-payroll preview, mark-paid and run deletion, so they cannot disagree.
 *
 * Invariant: the pending installments always add up to remainingBalance. A partly recovered
 * installment is split into a deducted part (tied to the payslip) and a pending remainder.
 */

const ymOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const currentYearMonth = () => ymOf();
export const shiftMonth = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  return ymOf(new Date(y, m - 1 + n, 1));
};

/** Money for this loan has not reached the employee yet (credited through a future payslip). */
export const awaitingPayrollDisbursement = (loan) => loan?.disbursement?.status === 'pending';

/** Pending installments due by `ym`, oldest first. Missed months are caught up here. */
export const dueInstallments = (loan, ym) =>
  (loan.schedule || [])
    .filter((s) => s.status === 'pending' && s.dueMonth <= ym)
    .sort((a, b) => a.dueMonth.localeCompare(b.dueMonth) || a.installmentNumber - b.installmentNumber);

/** What payroll should recover from this loan for `ym`, capped by the balance and by what the slip can bear. */
export function recoveryFor(loan, ym, cap = Infinity) {
  if (loan.status !== 'active' || awaitingPayrollDisbursement(loan)) return { amount: 0, installments: [] };
  const due = dueInstallments(loan, ym);
  const owed = due.reduce((s, i) => s + i.amount, 0);
  const amount = Math.max(0, Math.min(owed, loan.remainingBalance || 0, Math.floor(cap)));
  return { amount, installments: [...new Set(due.map((i) => i.installmentNumber))], short: owed - amount };
}

export function recoveryLine(loan, ym, cap) {
  const r = recoveryFor(loan, ym, cap);
  if (!r.amount) return null;
  const isAdvance = loan.type === 'advance';
  const nums = r.installments.length > 1 ? `${r.installments[0]}–${r.installments[r.installments.length - 1]}` : r.installments[0];
  return {
    name: isAdvance ? `Salary Advance Recovery (${loan.loanId})` : `Loan Installment (${loan.loanId})`,
    category: isAdvance ? 'advance' : 'loan_installment',
    amount: r.amount,
    description: `${isAdvance ? 'Advance recovery' : 'Installment'} ${nums} of ${loan.repaymentTenureMonths} for ${loan.loanId}${
      r.short > 0 ? ` (PKR ${(r.short / 100).toLocaleString('en-PK')} carried forward)` : ''
    }`
  };
}

/** Mark `amount` of the due installments as recovered by this payslip. Mutates the loan document. */
export function applyRecovery(loan, amount, { ym, payslipId, paidAt, note }) {
  let left = amount;
  for (const inst of dueInstallments(loan, ym)) {
    if (left <= 0) break;
    if (left >= inst.amount) {
      left -= inst.amount;
      Object.assign(inst, { status: 'deducted', paidAt, payslipId, notes: note });
    } else {
      // Split: the recovered part is settled, the rest stays due next month
      loan.schedule.push({ installmentNumber: inst.installmentNumber, dueMonth: inst.dueMonth, amount: left, status: 'deducted', paidAt, payslipId, notes: `${note} (part)` });
      inst.amount -= left;
      inst.notes = `PKR ${(left / 100).toLocaleString('en-PK')} recovered, rest carried forward`;
      left = 0;
    }
  }
  loan.schedule = [...loan.schedule].sort((a, b) => a.installmentNumber - b.installmentNumber || (a.status === 'pending') - (b.status === 'pending'));
  loan.remainingBalance = Math.max(0, loan.remainingBalance - amount);
  loan.totalRepaid = (loan.totalRepaid || 0) + amount;
  if (loan.remainingBalance === 0) loan.status = 'closed';
}

/** Undo what one payslip recovered (payroll run deleted). Mutates the loan document. */
export function revertRecovery(loan, payslipId, amount) {
  const id = String(payslipId);
  for (const inst of loan.schedule) {
    if (inst.payslipId && String(inst.payslipId) === id) Object.assign(inst, { status: 'pending', paidAt: null, payslipId: null, notes: '' });
  }
  // Re-merge pending parts of the same installment
  const merged = [];
  for (const inst of loan.schedule) {
    const twin = inst.status === 'pending' && merged.find((m) => m.status === 'pending' && m.installmentNumber === inst.installmentNumber);
    if (twin) {
      twin.amount += inst.amount;
      twin.notes = '';
    } else merged.push(inst);
  }
  loan.schedule = merged;
  loan.remainingBalance += amount;
  loan.totalRepaid = Math.max(0, (loan.totalRepaid || 0) - amount);
  if (loan.status === 'closed' && loan.remainingBalance > 0) loan.status = 'active';
}

export const disbursementLine = (loan) => ({
  name: `Loan Disbursement (${loan.loanId})`,
  category: 'loan_disbursement',
  amount: loan.amount,
  description: `${loan.type === 'advance' ? 'Salary advance' : 'Loan'} ${loan.loanId} credited through payroll, not taxable`,
  isTaxable: false
});

export const loanIdFromLine = (line) => line?.name?.match(/\(([^)]+)\)/)?.[1] || null;
