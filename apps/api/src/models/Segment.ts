import { Schema, model } from 'mongoose';

const segmentSchema = new Schema({
  conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  idx: { type: Number, required: true },
  startSec: { type: Number, required: true },
  endSec: { type: Number, required: true },
  speakerId: { type: String },
  language: { type: String },
  text: { type: String, required: true },
  editedText: { type: String }, // user correction; original text is preserved
  confidence: { type: Number },
});
segmentSchema.index({ conversationId: 1, idx: 1 }, { unique: true });
segmentSchema.index(
  { userId: 1, text: 'text', editedText: 'text' },
  {
    default_language: 'none',
    language_override: 'searchLanguage'
  }
);
export const Segment = model('Segment', segmentSchema);
