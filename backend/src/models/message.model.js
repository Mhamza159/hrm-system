import mongoose from 'mongoose';

const { Schema } = mongoose;

const attachmentSchema = new Schema(
  {
    url: {
      type: String,
      required: true,
      trim: true
    },
    fileType: {
      type: String,
      default: 'application/octet-stream'
    },
    fileName: {
      type: String,
      default: 'attachment'
    },
    fileSize: {
      type: Number,
      default: 0
    }
  },
  { _id: false }
);

const readReceiptSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    readAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const messageSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    content: {
      type: String,
      trim: true,
      default: ''
    },
    messageType: {
      type: String,
      enum: ['text', 'file', 'image', 'system'],
      default: 'text'
    },
    attachments: [attachmentSchema],
    readBy: [readReceiptSchema],
    // Quoted message (reply); must belong to the same conversation
    replyTo: {
      type: Schema.Types.ObjectId,
      ref: 'Message',
      default: null
    },
    reactions: [
      {
        _id: false,
        emoji: { type: String, required: true, maxlength: 16 },
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
      }
    ],
    // Client-generated id so the sender can swap its optimistic bubble for the saved one
    clientId: {
      type: String,
      default: null,
      maxlength: 64
    },
    editedAt: {
      type: Date,
      default: null
    },
    // Deleted messages stay as tombstones so the stream keeps its shape
    isDeleted: {
      type: Boolean,
      default: false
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

// Indexes
messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index({ senderId: 1 });
messageSchema.index({ content: 'text' });

export const Message = mongoose.model('Message', messageSchema);
export default Message;
