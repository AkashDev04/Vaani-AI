import { Schema, model } from 'mongoose';

export const CATEGORIES = ['student', 'business', 'client', 'interview', 'personal', 'other'] as const;
export const STATUSES = ['draft', 'uploaded', 'queued', 'processing', 'ready', 'failed'] as const;

const speakerSchema = new Schema(
  {
    speakerId: { type: String, required: true }, // stable id, e.g. "SPEAKER_00"
    label: { type: String, required: true }, // "Speaker 1"
    customName: { type: String },
    speakingSec: { type: Number, default: 0 },
    segmentCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const conversationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    description: { type: String, maxlength: 2000 },
    date: { type: Date, default: Date.now },
    languages: [String],
    durationSec: { type: Number, default: 0 },
    audioKey: { type: String }, // storage key; never exposed directly to clients
    status: { type: String, enum: STATUSES, default: 'draft' },
    speakers: [speakerSchema],
    // Set when transcript/speaker edits make AI notes out of date; user can regenerate.
    diarizationStatus: { type: String, enum: ['pending', 'done', 'skipped', 'failed'], default: 'pending' },
    diarizationError: { type: String },
    notesStatus: { type: String, enum: ['none', 'queued', 'processing', 'ready', 'failed'], default: 'none' },
    notesError: { type: String },
    notesStale: { type: Boolean, default: false },
    notesGeneratedAt: { type: Date },
  },
  { timestamps: true },
);
conversationSchema.index({ userId: 1, date: -1 });
conversationSchema.index({ userId: 1, status: 1 });
export const Conversation = model('Conversation', conversationSchema);
