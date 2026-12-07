/**
 * @file attritionScore.model.js
 * @description Mongoose Schema for Employee Attrition Risk Evaluation & Action Notes.
 * 
 * SPECIFICATION:
 * - Module: M17 Attrition Prediction (BUILD-GUIDE Section 26 · Rows 17.1, 17.2, 17.4)
 * - Layer: Persistence (MongoDB Collection: `attritionscores`)
 * - Identity Isolation: Unique constraint on `employeeId` guarantees one evaluated risk profile per employee.
 */

import mongoose from 'mongoose';

const retentionNoteSchema = new mongoose.Schema(
  {
    note: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    actionTaken: {
      type: String,
      required: true,
      enum: [
        'Compensation Review',
        'One-on-One Wellness Check',
        'Career Pathing / Promotion',
        'Workload Rebalancing',
        'Performance Counseling',
        'Other'
      ],
      default: 'One-on-One Wellness Check'
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    authorName: {
      type: String,
      required: true,
      trim: true
    },
    followUpDate: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

const attritionScoreSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true,
      unique: true,
      index: true
    },
    // Employees without a department are still scored
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true
    },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null
    },
    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
      index: true
    },
    // 'Leaving' = resignation submitted/accepted or serving notice (confirmed, not predicted)
    riskLevel: {
      type: String,
      required: true,
      enum: ['Low', 'Medium', 'High', 'Leaving'],
      index: true
    },
    // Points per signal (keys from attrition.engine SIGNALS)
    breakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    factors: [
      {
        _id: false,
        key: String,
        label: String,
        value: Number,
        weight: Number,
        points: Number,
        scored: Boolean,
        detail: String
      }
    ],
    topFactors: [
      {
        type: String,
        trim: true
      }
    ],
    // Previous run, for "risk went up / down"
    previousScore: { type: Number, default: null },
    previousLevel: { type: String, default: null },
    modelVersion: { type: Number, default: 1 },
    // LLM explanation and retention plan, cached until the factors change
    aiInsight: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    calculatedAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    notes: [retentionNoteSchema]
  },
  {
    timestamps: true
  }
);

// Compound and query optimization indexes
attritionScoreSchema.index({ departmentId: 1, riskLevel: 1 });
attritionScoreSchema.index({ riskScore: -1 });
attritionScoreSchema.index({ calculatedAt: -1 });

export const AttritionScore = mongoose.model('AttritionScore', attritionScoreSchema);

