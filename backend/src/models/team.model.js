/**
 * @file team.model.js
 * @description Mongoose model for functional organizational teams within departments.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Data Access Layer (Mongoose Schema)
 * - Invariants:
 *   1. Single Team Leader per team (must be an active eligible employee).
 *   2. Complete audit trail of member additions, removals, and role updates.
 *   3. Soft-archive and restore lifecycle; permanent deletion is blocked by policy.
 *   4. Team membership is independent of project/task assignments.
 */

import mongoose from 'mongoose';

const teamMemberSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Employee reference is required for team member']
    },
    role: {
      type: String,
      enum: ['Member', 'Lead', 'Senior', 'Specialist'],
      default: 'Member'
    },
    joinedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active'
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { _id: true }
);

const membershipHistorySchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true
    },
    action: {
      type: String,
      enum: ['added', 'removed', 'role_changed'],
      required: true
    },
    previousRole: {
      type: String,
      default: ''
    },
    newRole: {
      type: String,
      default: ''
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    date: {
      type: Date,
      default: Date.now
    },
    reason: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { _id: true }
);

const teamSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Team name is required'],
      trim: true,
      maxlength: [120, 'Team name cannot exceed 120 characters']
    },
    code: {
      type: String,
      required: [true, 'Team code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Team code cannot exceed 30 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department reference is required']
    },
    leaderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: [true, 'Team leader reference is required']
    },
    members: {
      type: [teamMemberSchema],
      default: []
    },
    membershipHistory: {
      type: [membershipHistorySchema],
      default: []
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      index: true
    },
    archivedAt: {
      type: Date,
      default: null
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    archiveReason: {
      type: String,
      trim: true,
      default: ''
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

// Compound Indexes for high-performance scoped querying
teamSchema.index({ code: 1, isDeleted: 1 }, { unique: true });
teamSchema.index({ departmentId: 1, isDeleted: 1 });
teamSchema.index({ leaderId: 1 });
teamSchema.index({ 'members.employeeId': 1 });

export const Team = mongoose.model('Team', teamSchema);
export default Team;
