export interface SegLite { startSec: number; endSec: number; speakerId?: string | null }
export interface SpeakerLite { speakerId: string; label: string; customName?: string | null }

/**
 * Speaking time comes from segment time spans (diarized speech, with user corrections applied), never word counts.
 * Percentages are shares of attributed speech. Silence is recording length minus all transcribed speech.
 */
export function computeSpeakerAnalytics(segments: SegLite[], speakers: SpeakerLite[], durationSec: number) {
  const sorted = [...segments].sort((a, b) => a.startSec - b.startSec);
  const dur = (s: SegLite) => Math.max(0, s.endSec - s.startSec);
  const stats = new Map(speakers.map((s) => [s.speakerId, { sec: 0, segs: 0, turns: 0 }]));
  let unassignedSec = 0, prev: string | null | undefined = undefined, changes = 0;
  for (const s of sorted) {
    const id = s.speakerId ?? null;
    const st = id ? stats.get(id) : undefined;
    if (st) { st.sec += dur(s); st.segs += 1; if (prev !== id) st.turns += 1; } else unassignedSec += dur(s);
    if (prev !== undefined && prev !== id) changes += 1;
    prev = id;
  }
  const assigned = [...stats.values()].reduce((a, s) => a + s.sec, 0);
  const totalSpeech = assigned + unassignedSec;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    speakers: speakers.map((sp) => {
      const st = stats.get(sp.speakerId)!;
      return {
        speakerId: sp.speakerId, label: sp.label, customName: sp.customName ?? undefined,
        speakingSec: Math.round(st.sec * 10) / 10, percentage: assigned ? r1((st.sec / assigned) * 100) : 0,
        segmentCount: st.segs, turnCount: st.turns,
      };
    }),
    totalSpeechSec: Math.round(totalSpeech * 10) / 10,
    unassignedSec: Math.round(unassignedSec * 10) / 10,
    silenceSec: Math.max(0, Math.round((durationSec - totalSpeech) * 10) / 10),
    speakerChanges: changes,
    timeline: sorted.map((s) => ({ s: Math.round(s.startSec * 100) / 100, e: Math.round(s.endSec * 100) / 100, sp: s.speakerId ?? null })),
  };
}
