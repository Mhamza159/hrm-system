/**
 * @file template.model.js
 * @description Mongoose schema for reusable Project Charters and Task Checklist Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Domain: Template Management & Workflow Standardization
 * - Features:
 *   - Project Templates: Standardized charters with default duration, milestone offsets, and task checklists.
 *   - Task Templates: Reusable checklists and execution definitions.
 *   - Scoping: Global, department-specific, or squad/team-specific.
 */

import mongoose from 'mongoose';

const templateMilestoneSubSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Milestone name is required'],
      trim: true,
      maxlength: [120, 'Milestone name cannot exceed 120 characters']
    },
    dayOffset: {
      type: Number,
      required: [true, 'Day offset is required'],
      min: [0, 'Day offset cannot be negative'],
      default: 0
    },
    description: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { _id: true }
);

const templateSubtaskSubSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Subtask title is required'],
      trim: true,
      maxlength: [150, 'Subtask title cannot exceed 150 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { _id: true }
);

const templateTaskSubSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: [150, 'Task title cannot exceed 150 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium'
    },
    dayOffset: {
      type: Number,
      default: 0,
      min: [0, 'Day offset cannot be negative']
    },
    durationDays: {
      type: Number,
      default: 7,
      min: [1, 'Task duration must be at least 1 day']
    },
    estimatedHours: {
      type: Number,
      default: 0,
      min: [0, 'Estimated hours cannot be negative']
    },
    milestoneName: {
      type: String,
      trim: true,
      default: ''
    },
    subtasks: {
      type: [templateSubtaskSubSchema],
      default: []
    }
  },
  { _id: true }
);

const templateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true,
      minlength: [2, 'Template name must be at least 2 characters'],
      maxlength: [150, 'Template name cannot exceed 150 characters']
    },
    code: {
      type: String,
      required: [true, 'Template code is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Template code cannot exceed 40 characters']
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    type: {
      type: String,
      enum: ['project', 'task'],
      default: 'project',
      required: [true, 'Template type is required']
    },
    category: {
      type: String,
      trim: true,
      default: 'General'
    },
    scope: {
      type: String,
      enum: ['global', 'department', 'team'],
      default: 'global'
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null
    },
    projectData: {
      defaultDurationDays: {
        type: Number,
        default: 30,
        min: [1, 'Default duration must be at least 1 day']
      },
      estimatedHours: {
        type: Number,
        default: 0,
        min: [0, 'Estimated hours cannot be negative']
      },
      priority: {
        type: String,
        enum: ['low', 'medium', 'high', 'urgent'],
        default: 'medium'
      },
      milestones: {
        type: [templateMilestoneSubSchema],
        default: []
      },
      tasks: {
        type: [templateTaskSubSchema],
        default: []
      }
    },
    taskData: {
      priority: {
        type: String,
        enum: ['low', 'medium', 'high', 'urgent'],
        default: 'medium'
      },
      estimatedHours: {
        type: Number,
        default: 0,
        min: [0, 'Estimated hours cannot be negative']
      },
      subtasks: {
        type: [templateSubtaskSubSchema],
        default: []
      },
      checklist: {
        type: [String],
        default: []
      }
    },
    tags: {
      type: [String],
      default: []
    },
    isActive: {
      type: Boolean,
      default: true
    },
    usageCount: {
      type: Number,
      default: 0,
      min: [0, 'Usage count cannot be negative']
    },
    // Set on each instantiation (updatedAt also moves on edits, so it cannot stand in)
    lastUsedAt: {
      type: Date,
      default: null
    },
    createdById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator user reference is required']
    },
    updatedById: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    isDeleted: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

// Compound Indexes for fast listing, deduplication, and scoping
templateSchema.index({ code: 1, isDeleted: 1 });
templateSchema.index({ type: 1, isDeleted: 1, isActive: 1 });
templateSchema.index({ category: 1, isDeleted: 1 });
templateSchema.index({ departmentId: 1, isDeleted: 1 });
templateSchema.index({ teamId: 1, isDeleted: 1 });

export const Template = mongoose.models.Template || mongoose.model('Template', templateSchema);
export const ProjectTemplate = Template;
export default Template;
