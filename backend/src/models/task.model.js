/**
 * @file task.model.js
 * @description Mongoose model for project tasks, subtask checklists, multi-assignees, and approval workflows.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 * - Layer: Data Access Layer (Mongoose Model)
 * - Invariants:
 *   1. Independent deadline bounds: subtask dueDate <= parent task dueDate.
 *   2. Cascading progress: subtask check-offs dynamically calculate parent task progress (0-100%).
 *   3. Approval workflow: when requiresApproval=true, completing transitions to 'in_review' until manager signs off.
 *   4. Soft-deletion: isDeleted=true preserves all historical logs and audit records.
 */

import mongoose from 'mongoose';

const subtaskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Subtask title is required'],
      trim: true,
      maxlength: [200, 'Subtask title cannot exceed 200 characters']
    },
    isCompleted: {
      type: Boolean,
      default: false
    },
    completedAt: {
      type: Date,
      default: null
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null
    },
    assigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      default: null
    },
    dueDate: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

const reviewHistorySchema = new mongoose.Schema(
  {
    decision: {
      type: String,
      enum: ['approved', 'changes_requested', 'rejected', 'resubmitted'],
      required: true
    },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    },
    previousStatus: {
      type: String,
      default: null
    },
    newStatus: {
      type: String,
      default: null
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: [200, 'Task title cannot exceed 200 characters']
    },
    taskCode: {
      type: String,
      required: [true, 'Task code is required'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Task code cannot exceed 30 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project reference is required']
    },
    milestoneId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Milestone',
      default: null,
      index: true
    },
    dependencies: {
      type: [
        {
          taskId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Task',
            required: true
          },
          type: {
            type: String,
            enum: ['FS', 'SS', 'FF', 'SF'],
            default: 'FS'
          }
        }
      ],
      default: []
    },
    isRecurring: {
      type: Boolean,
      default: false,
      index: true
    },
    recurrence: {
      frequency: {
        type: String,
        enum: ['daily', 'weekly', 'biweekly', 'monthly'],
        default: null
      },
      interval: {
        type: Number,
        min: 1,
        default: 1
      },
      endDate: {
        type: Date,
        default: null
      },
      lastGeneratedAt: {
        type: Date,
        default: null
      },
      nextRunDate: {
        type: Date,
        default: null
      },
      // Set while the task's project is archived or deleted; generation resumes on restore
      paused: {
        type: Boolean,
        default: false
      }
    },
    // The due date the 24-hour reminder was last sent for; a new due date re-arms it
    deadlineAlertedFor: {
      type: Date,
      default: null
    },
    assigneeIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Employee'
        }
      ],
      default: []
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter is required']
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
      index: true
    },
    status: {
      type: String,
      enum: ['todo', 'in_progress', 'in_review', 'completed', 'blocked', 'cancelled'],
      default: 'todo',
      index: true
    },
    startDate: {
      type: Date,
      default: null
    },
    dueDate: {
      type: Date,
      default: null,
      index: true
    },
    estimatedHours: {
      type: Number,
      min: [0, 'Estimated hours cannot be negative'],
      default: 0
    },
    actualHours: {
      type: Number,
      min: [0, 'Actual hours cannot be negative'],
      default: 0
    },
    completedAt: {
      type: Date,
      default: null
    },
    requiresApproval: {
      type: Boolean,
      default: false
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    approvalNotes: {
      type: String,
      trim: true,
      default: ''
    },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    submittedAt: {
      type: Date,
      default: null
    },
    submissionNotes: {
      type: String,
      trim: true,
      default: ''
    },
    reviewHistory: {
      type: [reviewHistorySchema],
      default: []
    },
    subtasks: {
      type: [subtaskSchema],
      default: []
    },
    progress: {
      type: Number,
      min: [0, 'Progress cannot be negative'],
      max: [100, 'Progress cannot exceed 100 percent'],
      default: 0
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

// Compound Indexes for fast queries & scoping
taskSchema.index({ taskCode: 1, isDeleted: 1 });
taskSchema.index({ projectId: 1, isDeleted: 1 });
taskSchema.index({ projectId: 1, status: 1 });
taskSchema.index({ assigneeIds: 1 });
taskSchema.index({ reporterId: 1 });
taskSchema.index({ milestoneId: 1, isDeleted: 1 });
taskSchema.index({ isRecurring: 1, 'recurrence.nextRunDate': 1 });

export const Task = mongoose.model('Task', taskSchema);
