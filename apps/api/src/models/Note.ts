import { Schema, model } from 'mongoose';
import { evidenceField } from './evidence';

const claim = new Schema({ text: { type: String, required: true }, evidenceSegmentIds: evidenceField }, { _id: false });

const noteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, unique: true },
    summary: { type: String, required: true },
    summaryEvidenceSegmentIds: evidenceField,
    topics: [claim],
    takeaways: [claim],
    questions: [claim],
    followUps: [claim],
    quotes: [claim],
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
export const Note = model('Note', noteSchema);
