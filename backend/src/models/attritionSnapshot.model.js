/**
 * @file attritionSnapshot.model.js
 * @description One risk reading per employee per day (M17). Powers trend charts and the
 * accuracy backtest; kept after an employee leaves.
 */

import mongoose from 'mongoose';

const attritionSnapshotSchema = new mongoose.Schema(
  {
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    riskLevel: { type: String, enum: ['Low', 'Medium', 'High', 'Leaving'], required: true },
    breakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
    modelVersion: { type: Number, default: 1 },
    // UTC midnight of the day the reading belongs to
    day: { type: Date, required: true }
  },
  { timestamps: true }
);

attritionSnapshotSchema.index({ employeeId: 1, day: 1 }, { unique: true });
attritionSnapshotSchema.index({ day: 1, departmentId: 1 });

export const AttritionSnapshot = mongoose.model('AttritionSnapshot', attritionSnapshotSchema);
export default AttritionSnapshot;
