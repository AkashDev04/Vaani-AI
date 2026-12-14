import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDuration, speakerColor, speakerName, type ConversationSummary } from '../lib/api';
import { EmptyState, ErrorText, TurnStrip } from '../components/ui';

export default function AnalyticsOverview() {
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ items: ConversationSummary[] }>('/conversations?status=ready&limit=50').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">Analytics</h1>
      <ErrorText>{error}</ErrorText>
      {!items ? <p className="text-sm text-muted" aria-busy="true">Loading…</p> : items.length === 0 ? (
        <EmptyState title="Nothing to analyse yet">Speaker analytics appear once a conversation has been transcribed.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((c) => {
            const total = c.speakers.reduce((a, s) => a + s.speakingSec, 0);
            return (
              <li key={c.id} className="space-y-2 px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <Link to={`/conversations/${c.id}`} className="truncate font-medium hover:text-accent">{c.title}</Link>
                  <span className="shrink-0 text-xs text-muted">{formatDuration(c.durationSec)}</span>
                </div>
                {c.speakers.length === 0 ? <p className="text-xs text-muted">No speaker data for this conversation.</p> : (
                  <>
                    <TurnStrip speakers={c.speakers} />
                    <p className="flex flex-wrap gap-x-4 text-xs text-muted">
                      {c.speakers.map((s, i) => (
                        <span key={s.speakerId}><span aria-hidden className="mr-1 inline-block size-2 rounded-full" style={{ background: speakerColor(i) }} />
                          {speakerName(s)} {total ? Math.round((s.speakingSec / total) * 100) : 0}%</span>
                      ))}
                    </p>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
