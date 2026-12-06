/**
 * @file chatMessage.model.js
 * @description Mongoose schema for persistent user-assistant conversational turns in M16 HR Chatbot.
 * 
 * SPECIFICATION:
 * - Module: M16 HR Chatbot (BUILD-GUIDE Section 25 · Rows 16.2 & 16.8)
 */

import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      index: true
    },
    threadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatThread',
      index: true
    },
    role: {
      type: String,
      enum: ['user', 'assistant', 'system', 'tool'],
      required: true
    },
    content: {
      type: String,
      required: true,
      trim: true
    },
    language: {
      type: String,
      enum: ['en', 'ur-roman'],
      default: 'en'
    },
    toolCalls: [
      {
        id: String,
        name: String,
        arguments: mongoose.Schema.Types.Mixed,
        result: mongoose.Schema.Types.Mixed
      }
    ],
    actions: [
      {
        type: { type: String }, // 'confirm_leave', 'download_payslip', 'open_page', 'escalate_hr'
        label: { type: String },
        payload: mongoose.Schema.Types.Mixed,
        // confirm_leave only: pending until the user confirms or cancels the card
        status: { type: String, enum: ['pending', 'done', 'cancelled', null], default: null }
      }
    ],
    sources: [
      {
        policyDocId: { type: mongoose.Schema.Types.ObjectId, ref: 'PolicyDoc' },
        kind: String, // 'policy' (Company Policies), 'document' (knowledge base upload), 'faq' (answered question)
        refId: mongoose.Schema.Types.ObjectId,
        title: String,
        category: String,
        snippet: String,
        link: String
      }
    ],
    // 'Gemini' / 'OpenAI' when a model wrote the reply, 'offline' for the built-in engine, 'hr' for an HR answer
    provider: { type: String, default: null },
    feedback: { type: String, enum: ['up', 'down', null], default: null },
    isCleared: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    timestamps: true
  }
);

chatMessageSchema.index({ userId: 1, createdAt: 1 });
chatMessageSchema.index({ threadId: 1, createdAt: 1 });

export const ChatMessage = mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);

