/**
 * @file milestone.model.js
 * @description Mongoose model for Project Milestones, target completion dates, and deliverable tracking.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-10)
 * - Layer: Data Access Layer (Mongoose Model)
 * - Invariants:
 *   1. Milestones belong strictly to a Project.
 *   2. Progress (0-100%) is computed dynamically from assigned tasks.
 *   3. Soft-deletion: isDeleted=true preserves historical delivery metrics.
 */

import mongoose from 'mongoose';

const milestoneSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Milestone name is required'],
      trim: true,
      maxlength: [150, 'Milestone name cannot exceed 150 characters']
    },
    code: {
      type: String,
      required: [true, 'Milestone code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Milestone code cannot exceed 30 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required'],
      index: true
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null,
      index: true
    },
    startDate: {
      type: Date,
      default: null
    },
    dueDate: {
      type: Date,
      required: [true, 'Target due date is required'],
      index: true
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
      index: true
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'achieved', 'missed'],
      default: 'pending',
      index: true
    },
    order: {
      type: Number,
      default: 0
    },
    achievedAt: {
      type: Date,
      default: null
    },
    progress: {
      type: Number,
      min: [0, 'Progress cannot be negative'],
      max: [100, 'Progress cannot exceed 100 percent'],
      default: 0
    },
    deliverables: {
      type: [
        {
          title: {
            type: String,
            required: [true, 'Deliverable title is required'],
            trim: true
          },
          isCompleted: {
            type: Boolean,
            default: false
          },
          completedAt: {
            type: Date,
            default: null
          }
        }
      ],
      default: []
    },
    dependencies: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Milestone'
        }
      ],
      default: []
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    timestamps: true
  }
);

// Compound Indexes for fast queries
milestoneSchema.index({ projectId: 1, isDeleted: 1 });
milestoneSchema.index({ projectId: 1, status: 1 });
milestoneSchema.index({ projectId: 1, code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });

export const Milestone = mongoose.model('Milestone', milestoneSchema);
