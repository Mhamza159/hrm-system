/**
 * @file attachment.model.js
 * @description Mongoose Data Model for 4-Level Unified Attachment Architecture & Versioning.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Projects & Teams (Plan 42-05)
 * - Polymorphic 4-Level Attachment Association:
 *   1. Team (Charters, SOPs, Team Agreements)
 *   2. Project (PRDs, SOWs, Architecture Blueprints, Contracts)
 *   3. Task (Specifications, Figma Exports, Acceptance Criteria)
 *   4. Subtask (Code Diffs, QA Logs, Evidence of Completion)
 * - Versioning: Tracks current version number ($v_1, v_2, \dots$) and full historical snapshot logs.
 * - Storage Strategy: Cloudinary cloud storage or local filesystem fallback with asset lifecycle tracking.
 */

import mongoose, { Schema } from 'mongoose';

const versionSnapshotSchema = new Schema(
  {
    version: {
      type: Number,
      required: true
    },
    fileName: {
      type: String,
      required: true,
      trim: true
    },
    fileUrl: {
      type: String,
      required: true
    },
    fileSize: {
      type: Number,
      required: true
    },
    fileType: {
      type: String,
      required: true
    },
    publicId: {
      type: String,
      default: null
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    },
    notes: {
      type: String,
      default: '',
      trim: true
    }
  },
  { _id: true }
);

const attachmentSchema = new Schema(
  {
    // Target Entity Polymorphic Linking
    entityType: {
      type: String,
      required: [true, 'Attachment target entityType is required'],
      enum: {
        values: ['Team', 'Project', 'Task', 'Subtask'],
        message: 'Invalid attachment entityType. Allowed: Team, Project, Task, Subtask'
      },
      index: true
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: [true, 'Attachment target entityId is required'],
      index: true
    },

    // Current File Metadata
    fileName: {
      type: String,
      required: [true, 'Attachment original fileName is required'],
      trim: true
    },
    fileUrl: {
      type: String,
      required: [true, 'Attachment fileUrl is required'],
      trim: true
    },
    fileType: {
      type: String,
      required: [true, 'Attachment MIME fileType is required'],
      trim: true
    },
    fileSize: {
      type: Number,
      required: [true, 'Attachment fileSize in bytes is required'],
      min: [0, 'File size cannot be negative']
    },
    publicId: {
      type: String,
      default: null,
      trim: true
    },
    description: {
      type: String,
      default: '',
      trim: true
    },

    // Revision / Versioning
    version: {
      type: Number,
      default: 1,
      min: 1
    },
    versionHistory: {
      type: [versionSnapshotSchema],
      default: []
    },

    // Ownership & Creator
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Uploader user ID is required'],
      index: true
    },

    // Soft-Deletion Lifecycle
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    deletedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Compound indexes for rapid lookup of active attachments per entity
attachmentSchema.index({ entityType: 1, entityId: 1, isDeleted: 1 });
attachmentSchema.index({ uploadedBy: 1, isDeleted: 1 });
attachmentSchema.index({ createdAt: -1 });

export const Attachment = mongoose.models.Attachment || mongoose.model('Attachment', attachmentSchema);
