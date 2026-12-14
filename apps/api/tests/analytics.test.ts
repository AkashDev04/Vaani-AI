import { describe, expect, it } from 'vitest';
import { computeSpeakerAnalytics } from '../src/services/analytics';
import { parseRange } from '../src/utils/range';
import { signAccessToken, signAudioToken, verifyAccessToken, verifyAudioToken } from '../src/utils/security';

const sp = [{ speakerId: 'A', label: 'Speaker 1' }, { speakerId: 'B', label: 'Speaker 2', customName: 'Priya' }];

describe('computeSpeakerAnalytics', () => {
  it('uses time spans, not word counts, and computes percentages, turns and silence', () => {
    const r = computeSpeakerAnalytics([
      { startSec: 0, endSec: 30, speakerId: 'A' }, { startSec: 30, endSec: 40, speakerId: 'B' },
      { startSec: 45, endSec: 60, speakerId: 'A' }, { startSec: 60, endSec: 70, speakerId: 'A' },
    ], sp, 100);
    const [a, b] = r.speakers;
    expect(a).toMatchObject({ speakingSec: 55, percentage: 84.6, segmentCount: 3, turnCount: 2 });
    expect(b).toMatchObject({ speakingSec: 10, percentage: 15.4, segmentCount: 1, turnCount: 1, customName: 'Priya' });
    expect(r.totalSpeechSec).toBe(65);
    expect(r.silenceSec).toBe(35);
    expect(r.speakerChanges).toBe(2);
    expect(r.timeline).toHaveLength(4);
  });
  it('handles unassigned segments, unsorted input and empty data', () => {
    const r = computeSpeakerAnalytics([{ startSec: 10, endSec: 20 }, { startSec: 0, endSec: 10, speakerId: 'A' }], sp, 20);
    expect(r.unassignedSec).toBe(10);
    expect(r.speakers[0].percentage).toBe(100);
    expect(computeSpeakerAnalytics([], sp, 0).speakers.every((s) => s.percentage === 0)).toBe(true);
  });
  it('ignores segments that point at an unknown speaker instead of crashing', () => {
    expect(computeSpeakerAnalytics([{ startSec: 0, endSec: 5, speakerId: 'GHOST' }], sp, 10).unassignedSec).toBe(5);
  });
});

describe('parseRange', () => {
  it('parses normal, open-ended and suffix ranges', () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
  });
  it('rejects unsatisfiable or malformed ranges', () => {
    for (const h of ['bytes=100-', 'bytes=20-10', 'bytes=-', 'bytes=0-1,5-6', 'items=0-1', 'bytes=-0']) expect(parseRange(h, 100)).toBe('invalid');
  });
});

describe('audio tokens', () => {
  it('round-trips and is not interchangeable with access tokens', () => {
    const t = signAudioToken('u1', 'c1');
    expect(verifyAudioToken(t)).toEqual({ userId: 'u1', conversationId: 'c1' });
    expect(verifyAccessToken(t)).toBeNull();
    expect(verifyAudioToken(signAccessToken('u1'))).toBeNull();
    expect(verifyAudioToken('junk')).toBeNull();
  });
});
