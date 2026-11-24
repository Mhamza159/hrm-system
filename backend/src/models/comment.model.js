/**
 * @file comment.model.js
 * @description Mongoose Data Model for Threaded Discussions, Comments, @Mentions & Reactions.
 * 
 * SPECIFICATION & GOVERNANCE:
 * - Module: M22 Projects & Teams (Plan 42-06)
 * - Polymorphic Association: Project, Task, Team
 * - Threading: parentId references root comment; replyCount tracks nested reply depth.
 * - Collaboration: @mentions of User IDs, Attachment linking, and emoji reactions.
 * - 24-Hour Edit Window: Authors can only edit within 24h of creation.
 * - Soft-Deletion: Retains discussion continuity for threaded replies.
 */

import mongoose, { Schema } from 'mongoose';

const reactionSchema = new Schema(
  {
    emoji: {
      type: String,
      required: true,
      trim: true
    },
    users: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User'
      }
    ]
  },
  { _id: false }
);

const commentSchema = new Schema(
  {
    // Target Entity Polymorphic Linking
    entityType: {
      type: String,
      required: [true, 'Comment target entityType is required'],
      enum: {
        values: ['Project', 'Task', 'Team'],
        message: 'Invalid comment entityType. Allowed: Project, Task, Team'
      },
      index: true
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: [true, 'Comment target entityId is required'],
      index: true
    },

    // Threading
    parentId: {
      type: Schema.Types.ObjectId,
      ref: 'Comment',
      default: null,
      index: true
    },
    replyCount: {
      type: Number,
      default: 0,
      min: 0
    },

    // Content & Mentions
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      maxlength: [4000, 'Comment content cannot exceed 4000 characters']
    },
    mentions: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    attachments: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Attachment'
      }
    ],

    // Authorship
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Comment authorId is required'],
      index: true
    },

    // Edit Lifecycle (24-Hour Window)
    isEdited: {
      type: Boolean,
      default: false
    },
    editedAt: {
      type: Date,
      default: null
    },

    // Emoji Reactions
    reactions: {
      type: [reactionSchema],
      default: []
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

// Compound indexes for rapid lookup of active comments per entity
commentSchema.index({ entityType: 1, entityId: 1, parentId: 1, isDeleted: 1 });
commentSchema.index({ authorId: 1, isDeleted: 1 });
commentSchema.index({ createdAt: 1 });

export const Comment = mongoose.models.Comment || mongoose.model('Comment', commentSchema);
