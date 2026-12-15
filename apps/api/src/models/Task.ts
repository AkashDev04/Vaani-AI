import { Schema, model } from 'mongoose';
import { evidenceField } from './evidence';

const taskSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 2000 },
    assignee: { type: String }, // null/undefined = unassigned; never guessed
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    dueDate: { type: Date }, // only when a deadline was explicitly stated in the conversation
    dueText: { type: String }, // the stated deadline wording, shown when no exact date could be derived
    evidenceQuote: { type: String }, // short excerpt, verified against the cited transcript lines
    userEdited: { type: Boolean, default: false }, // edited tasks survive notes regeneration
    status: { type: String, enum: ['pending', 'in_progress', 'completed'], default: 'pending' },
    createdBy: { type: String, enum: ['ai', 'user'], default: 'ai' },
    evidenceSegmentIds: evidenceField,
  },
  { timestamps: true },
);
taskSchema.index({ userId: 1, status: 1, dueDate: 1 });
taskSchema.index({ conversationId: 1 });
export const Task = model('Task', taskSchema);
