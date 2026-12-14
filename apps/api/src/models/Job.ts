import { Schema, model } from 'mongoose';

export const ACTIVE_JOB_STATUSES = ['queued', 'running'] as const;

const jobSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    type: { type: String, enum: ['transcribe', 'diarize', 'generate_notes'], required: true },
    status: { type: String, enum: ['queued', 'running', 'succeeded', 'failed'], default: 'queued' },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    lockedBy: { type: String },
    lockedAt: { type: Date },
    params: { type: Schema.Types.Mixed, default: {} }, // e.g. { language: 'mr' | 'auto' }
    stage: { type: String }, // 'transcribing' | 'diarizing' (shown in the UI)
    progress: { type: Number, default: 0, min: 0, max: 100 },
    error: { type: String },
  },
  { timestamps: true },
);
// Duplicate-job prevention: at most one active job per conversation + type.
jobSchema.index(
  { conversationId: 1, type: 1 },
  { unique: true, partialFilterExpression: { status: { $in: [...ACTIVE_JOB_STATUSES] } } },
);
jobSchema.index({ status: 1, createdAt: 1 });
export const Job = model('Job', jobSchema);
