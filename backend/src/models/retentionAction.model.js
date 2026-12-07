/**
 * @file retentionAction.model.js
 * @description A retention step for an at-risk employee (M17): what will be done, by whom,
 * by when, and how it turned out. Replaces free-text notes on the score.
 */

import mongoose from 'mongoose';

export const RETENTION_ACTION_TYPES = [
  'Compensation Review',
  'One-on-One Wellness Check',
  'Career Pathing / Promotion',
  'Workload Rebalancing',
  'Performance Counseling',
  'Recognition',
  'Training / Upskilling',
  'Flexible Work',
  'Other'
];

const retentionActionSchema = new mongoose.Schema(
  {
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    scoreId: { type: mongoose.Schema.Types.ObjectId, ref: 'AttritionScore', default: null },
    type: { type: String, enum: RETENTION_ACTION_TYPES, default: 'One-on-One Wellness Check' },
    note: { type: String, required: true, trim: true, maxlength: 1000 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    dueDate: { type: Date, default: null },
    status: { type: String, enum: ['open', 'done', 'cancelled'], default: 'open', index: true },
    outcome: { type: String, trim: true, maxlength: 1000, default: '' },
    completedAt: { type: Date, default: null },
    // Risk when the action was created, to show whether it helped
    riskAtCreation: { type: Number, default: null },
    source: { type: String, enum: ['manual', 'ai_plan', 'legacy_note'], default: 'manual' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastReminderAt: { type: Date, default: null }
  },
  { timestamps: true }
);

retentionActionSchema.index({ status: 1, dueDate: 1 });

export const RetentionAction = mongoose.model('RetentionAction', retentionActionSchema);
export default RetentionAction;
