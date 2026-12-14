import type { Types } from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Segment } from '../models/Segment';
import { Note } from '../models/Note';
import { Task } from '../models/Task';
import { Decision } from '../models/Decision';
import { Job } from '../models/Job';
import { User } from '../models/User';
import { storage as defaultStorage, type StorageProvider } from '../storage/local';

/** Derived collections keyed by conversationId. Add new ones here so deletion stays complete. */
const DERIVED = [Segment, Note, Task, Decision, Job] as const;

/**
 * Permanently deletes a conversation: audio first (aborts on failure so nothing is
 * orphaned and the user can retry), then all derived data, then the conversation.
 */
export async function deleteConversation(
  userId: string | Types.ObjectId,
  conversationId: string | Types.ObjectId,
  store: StorageProvider = defaultStorage,
): Promise<boolean> {
  const convo = await Conversation.findOne({ _id: conversationId, userId });
  if (!convo) return false;
  if (convo.audioKey) await store.secureDelete(convo.audioKey);
  for (const M of DERIVED) await (M as any).deleteMany({ conversationId: convo._id, userId });
  await Conversation.deleteOne({ _id: convo._id, userId });
  return true;
}

/** Deletes the account and everything it owns. */
export async function deleteAccount(userId: string, store: StorageProvider = defaultStorage) {
  const convos = await Conversation.find({ userId }).select('_id');
  for (const c of convos) await deleteConversation(userId, c._id as Types.ObjectId, store);
  await User.deleteOne({ _id: userId });
}

/** Call after transcript or speaker edits. Only flags conversations that already have AI notes. */
export async function markNotesStale(userId: string, conversationId: string) {
  await Conversation.updateOne({ _id: conversationId, userId, notesGeneratedAt: { $exists: true } }, { $set: { notesStale: true } });
}
