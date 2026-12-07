/**
 * @file idCard.model.js
 * @description One row per issued employee ID card. The live card has status 'active';
 * renewing supersedes it and inserts the next version, so the rows double as card history.
 */

import mongoose from 'mongoose';

const idCardSchema = new mongoose.Schema(
  {
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true, index: true },
    version: { type: Number, required: true, min: 1 },
    cardNumber: { type: String, required: true, trim: true },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    validityYears: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['active', 'superseded', 'revoked'], default: 'active' },
    reason: { type: String, enum: ['initial', 'renewal', 'replacement'], default: 'initial' },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Random, unguessable: printed in the QR so a scan can verify the card without exposing employee codes
    verifyToken: { type: String, required: true, unique: true },
    renewalRequestedAt: { type: Date, default: null },
    renewalRequestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Last expiry reminder sent for this card (30, 7 or 0 days before expiry); null = none yet
    reminderStage: { type: Number, enum: [null, 30, 7, 0], default: null }
  },
  { timestamps: true }
);

// Exactly one live card per employee
idCardSchema.index({ employeeId: 1 }, { unique: true, partialFilterExpression: { status: 'active' }, name: 'one_active_card' });
idCardSchema.index({ status: 1, expiresAt: 1 });

export const IdCard = mongoose.model('IdCard', idCardSchema);
