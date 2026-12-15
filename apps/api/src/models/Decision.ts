import { Schema, model } from 'mongoose';
import { evidenceField } from './evidence';

const decisionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    text: { type: String, required: true, maxlength: 1000 },
    context: { type: String, maxlength: 2000 },
    proposedBy: { type: String },
    evidenceQuote: { type: String },
    createdBy: { type: String, enum: ['ai', 'user'], default: 'ai' },
    state: { type: String, enum: ['agreed', 'tentative'], required: true },
    evidenceSegmentIds: evidenceField,
  },
  { timestamps: true },
);
decisionSchema.index({ userId: 1, createdAt: -1 });
decisionSchema.index({ conversationId: 1 });
export const Decision = model('Decision', decisionSchema);
