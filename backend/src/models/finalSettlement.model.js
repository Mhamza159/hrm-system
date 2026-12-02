/**
 * @file finalSettlement.model.js
 * @description Full & final settlement of a leaving employee. Amounts are integer paisa and are
 * always computed by the server: system lines come from the payroll, leave, loan and expense
 * records; manual lines need a reason and record who added them. One open settlement per employee.
 *
 * Lifecycle: draft → pending_approval → approved → paid, with on_hold / rejected / cancelled.
 */

import mongoose from 'mongoose';

export const SETTLEMENT_STATUSES = ['draft', 'pending_approval', 'approved', 'paid', 'on_hold', 'rejected', 'cancelled'];
export const EXIT_TYPES = ['resignation', 'termination', 'retirement', 'contract_end', 'other'];

const lineSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['earning', 'deduction'], required: true },
    code: { type: String, required: true }, // final_salary, leave_encashment, gratuity, expenses, approved_encashment, notice_recovery, loan, unpaid_leave, manual
    label: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    basis: { type: String, default: '' }, // how the system arrived at the amount, shown on the statement
    source: { type: String, enum: ['system', 'manual'], default: 'system' },
    reason: { type: String, default: '' },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ref: { type: String, default: '' }, // loan id, claim number, encashment id
    meta: { type: mongoose.Schema.Types.Mixed, default: null } // e.g. leave days per leave type, applied on payment
  },
  { _id: true }
);

const historySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    from: { type: String, default: '' },
    to: { type: String, default: '' },
    comment: { type: String, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    net: { type: Number, default: null } // net settlement at the time, so changes stay traceable
  },
  { _id: false }
);

const finalSettlementSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    resignationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resignation', default: null },
    exitType: { type: String, enum: EXIT_TYPES, required: true },
    lastWorkingDate: { type: Date, required: true },
    status: { type: String, enum: SETTLEMENT_STATUSES, default: 'draft', index: true },

    notice: {
      requiredDays: { type: Number, default: 0 },
      servedDays: { type: Number, default: 0 },
      shortfallDays: { type: Number, default: 0 },
      waived: { type: Boolean, default: false },
      waiverReason: { type: String, default: '' }
    },

    clearance: {
      checklistId: { type: mongoose.Schema.Types.ObjectId, ref: 'Checklist', default: null },
      status: { type: String, default: 'not_started' }, // not_started | pending | in_progress | completed
      progressPercent: { type: Number, default: 0 },
      pendingCategories: [{ type: String }],
      activeAssets: [{ type: String }],
      overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      overrideReason: { type: String, default: '' }
    },

    calculation: {
      basicSalary: { type: Number, default: 0 },
      grossSalary: { type: Number, default: 0 },
      dailyGross: { type: Number, default: 0 },
      dailyBasic: { type: Number, default: 0 },
      joiningDate: { type: Date, default: null },
      serviceYears: { type: Number, default: 0 },
      serviceDays: { type: Number, default: 0 },
      calculatedAt: { type: Date, default: null }
    },

    lines: [lineSchema],
    totalEarnings: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    netSettlement: { type: Number, default: 0 }, // negative: the employee owes the company

    payment: {
      method: { type: String, enum: ['bank_transfer', 'cash', 'cheque', null], default: null },
      paidAt: { type: Date, default: null },
      reference: { type: String, default: '' },
      remarks: { type: String, default: '' },
      paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
    },

    remarks: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    history: [historySchema]
  },
  { timestamps: true, versionKey: false }
);

// One settlement per employee that is still alive; rejected or cancelled ones can be redone
finalSettlementSchema.index(
  { employeeId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['draft', 'pending_approval', 'approved', 'paid', 'on_hold'] } } }
);
finalSettlementSchema.index({ status: 1, lastWorkingDate: -1 });

export const FinalSettlement = mongoose.model('FinalSettlement', finalSettlementSchema);
