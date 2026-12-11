import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Decision } from '../src/models/Decision';
import { Note } from '../src/models/Note';
import { Task } from '../src/models/Task';

const id = () => new Types.ObjectId();
const base = { userId: id(), conversationId: id() };

describe('AI output must cite transcript evidence', () => {
  it('rejects tasks without evidence', () => {
    expect(new Task({ ...base, title: 'Send report', evidenceSegmentIds: [] }).validateSync()?.errors.evidenceSegmentIds).toBeDefined();
    expect(new Task({ ...base, title: 'Send report', evidenceSegmentIds: [id()] }).validateSync()).toBeUndefined();
  });
  it('rejects decisions without evidence', () => {
    expect(new Decision({ ...base, text: 'Use Postgres', state: 'agreed', evidenceSegmentIds: [] }).validateSync()).toBeDefined();
    expect(new Decision({ ...base, text: 'Use Postgres', state: 'agreed', evidenceSegmentIds: [id()] }).validateSync()).toBeUndefined();
  });
  it('rejects takeaways and summary without evidence', () => {
    const bad = new Note({ ...base, summary: 's', summaryEvidenceSegmentIds: [id()], takeaways: [{ text: 't', evidenceSegmentIds: [] }] });
    expect(bad.validateSync()).toBeDefined();
    const noSummaryEvidence = new Note({ ...base, summary: 's', summaryEvidenceSegmentIds: [] });
    expect(noSummaryEvidence.validateSync()).toBeDefined();
  });
  it('does not invent owners or deadlines', () => {
    const t = new Task({ ...base, title: 'x', evidenceSegmentIds: [id()] });
    expect(t.assignee).toBeUndefined();
    expect(t.dueDate).toBeUndefined();
  });
  it('does not allow a tentative/agreed state to be omitted', () => {
    expect(new Decision({ ...base, text: 'x', evidenceSegmentIds: [id()] }).validateSync()?.errors.state).toBeDefined();
  });
});
