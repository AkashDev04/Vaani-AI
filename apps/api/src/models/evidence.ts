import { Schema } from 'mongoose';

/** Every AI-generated claim must cite at least one transcript segment. */
export const evidenceField = {
  type: [{ type: Schema.Types.ObjectId, ref: 'Segment' }],
  required: true,
  validate: {
    validator: (v: unknown[]) => Array.isArray(v) && v.length >= 1,
    message: 'At least one transcript evidence segment is required',
  },
};
