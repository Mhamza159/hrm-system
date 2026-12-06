/**
 * @file chatThread.model.js
 * @description One conversation of a user with the HR assistant (M16). Messages point here by threadId.
 */
import mongoose from 'mongoose';

const chatThreadSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, trim: true, maxlength: 120, default: 'New chat' },
    lastMessageAt: { type: Date, default: Date.now },
    messageCount: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

chatThreadSchema.index({ userId: 1, isDeleted: 1, lastMessageAt: -1 });

export const ChatThread = mongoose.models.ChatThread || mongoose.model('ChatThread', chatThreadSchema);
