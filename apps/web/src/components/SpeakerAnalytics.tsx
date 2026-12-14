import { formatClock, formatDuration, speakerColor, speakerName, type Analytics } from '../lib/api';
import { EmptyState } from './ui';

const LANE = 26;

export default function SpeakerAnalytics({ data, onSeek }: { data: Analytics; onSeek?: (sec: number) => void }) {
  const { speakers, timeline } = data;
  if (!speakers.length) {
    return <EmptyState title="No speaker data">Speaker detection did not run for this conversation, so there is nothing to compare yet.</EmptyState>;
  }
  const dur = data.durationSec || Math.max(...timeline.map((t) => t.e), 1);
  const stats: [string, string][] = [
    ['Speech', formatDuration(data.totalSpeechSec)], ['Silence', formatDuration(data.silenceSec)],
    ['Speaker changes', String(data.speakerChanges)], ...(data.unassignedSec > 0 ? [['Unassigned', formatDuration(data.unassignedSec)] as [string, string]] : []),
  ];

  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 divide-x divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4">
        {stats.map(([k, v]) => <div key={k} className="px-4 py-3"><dt className="text-xs text-muted">{k}</dt><dd className="font-display text-xl font-bold">{v}</dd></div>)}
      </dl>

      <section aria-labelledby="share" className="space-y-3">
        <h3 id="share" className="font-display text-lg font-medium">Speaking time</h3>
        <ul className="space-y-3">
          {speakers.map((s, i) => (
            <li key={s.speakerId}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                <span className="font-medium"><span aria-hidden className="mr-2 inline-block size-2.5 rounded-full" style={{ background: speakerColor(i) }} />{speakerName(s)}</span>
                <span className="tabular-nums text-muted">{formatDuration(s.speakingSec)} · {s.percentage}% · {s.segmentCount} segments · {s.turnCount} turns</span>
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line" role="img" aria-label={`${speakerName(s)} ${s.percentage}%`}>
                <div className="h-full rounded-full" style={{ width: `${s.percentage}%`, background: speakerColor(i) }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="timeline" className="space-y-2">
        <h3 id="timeline" className="font-display text-lg font-medium">Conversation timeline</h3>
        <div className="overflow-x-auto rounded-lg border border-line bg-surface p-3">
          <svg viewBox={`0 0 1000 ${speakers.length * LANE + 16}`} className="min-w-[36rem] w-full" role="img"
            aria-label={`Timeline of who spoke when across ${formatClock(dur)}`}>
            {speakers.map((s, i) => (
              <g key={s.speakerId}>
                <rect x="0" y={i * LANE + 3} width="1000" height={LANE - 6} fill="var(--line)" opacity="0.35" rx="3" />
                {timeline.filter((t) => t.sp === s.speakerId).map((t, k) => (
                  <rect key={k} x={(t.s / dur) * 1000} y={i * LANE + 3} width={Math.max(1.5, ((t.e - t.s) / dur) * 1000)} height={LANE - 6}
                    fill={speakerColor(i)} rx="2" className={onSeek ? 'cursor-pointer' : ''} onClick={() => onSeek?.(t.s)}>
                    <title>{`${speakerName(s)} ${formatClock(t.s)}-${formatClock(t.e)}`}</title>
                  </rect>
                ))}
              </g>
            ))}
            <text x="0" y={speakers.length * LANE + 12} fontSize="11" fill="var(--muted)">0:00</text>
            <text x="1000" y={speakers.length * LANE + 12} fontSize="11" fill="var(--muted)" textAnchor="end">{formatClock(dur)}</text>
          </svg>
        </div>
        {onSeek && <p className="text-xs text-muted">Click a block to play from there.</p>}
      </section>

      <p className="max-w-prose text-xs text-muted">
        Speaking time is measured from the time spans of transcribed speech attributed to each speaker, including your corrections, not from word counts.
        Speaking more does not mean contributing more. Speaker detection can be wrong, especially with overlapping voices.
      </p>
    </div>
  );
}
