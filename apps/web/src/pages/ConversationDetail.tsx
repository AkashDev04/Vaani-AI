import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatClock, formatDuration, LANGUAGE_NAMES, type ConversationSummary, type StatusResponse, type TranscriptSegment } from '../lib/api';
import { Button, EmptyState, ErrorText } from '../components/ui';

const ACTIVE = ['queued', 'processing'];

export default function ConversationDetail() {
  const { id } = useParams();
  const [convo, setConvo] = useState<ConversationSummary | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([
        api<{ conversation: ConversationSummary }>(`/conversations/${id}`),
        api<StatusResponse>(`/conversations/${id}/status`),
      ]);
      setConvo(c.conversation); setStatus(s); setError(null);
      if (s.status === 'ready') setSegments((await api<{ items: TranscriptSegment[] }>(`/conversations/${id}/segments`)).items);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load this conversation'); }
  }, [id]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!status || !ACTIVE.includes(status.status)) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [status, refresh]);

  const retry = async () => {
    try { await api(`/conversations/${id}/retry`, { method: 'POST' }); refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Retry failed'); }
  };

  if (error && !convo) return <div className="space-y-3"><ErrorText>{error}</ErrorText><Link className="text-accent underline" to="/conversations">Back to conversations</Link></div>;
  if (!convo || !status) return <p className="text-sm text-muted" aria-busy="true">Loading…</p>;

  const job = status.job;
  return (
    <div className="space-y-8">
      <header>
        <Link to="/conversations" className="text-sm text-muted hover:text-ink">Conversations</Link>
        <h1 className="font-display text-3xl font-bold tracking-tight">{convo.title}</h1>
        <p className="text-sm text-muted">
          {new Date(convo.date).toLocaleDateString()} · {convo.category}
          {convo.durationSec > 0 && ` · ${formatDuration(convo.durationSec)}`}
          {convo.languages?.length ? ` · ${convo.languages.map((l) => LANGUAGE_NAMES[l] ?? l).join(', ')}` : ''}
        </p>
      </header>
      <ErrorText>{error}</ErrorText>

      {status.status === 'draft' && <EmptyState title="No audio yet" action={<Link to="/new"><Button variant="ghost">Add a recording</Button></Link>}>This conversation has details but no audio.</EmptyState>}

      {ACTIVE.includes(status.status) && (
        <div className="rounded-lg border border-line bg-surface p-4" role="status">
          <p className="font-medium">{status.status === 'queued' ? 'Waiting for the transcription worker' : 'Transcribing'}</p>
          {status.status === 'queued' && <p className="text-sm text-muted">Start it on your machine with <code>python -m app.worker</code> in services/ai-worker. This page updates by itself.</p>}
          {status.status === 'processing' && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-[width]" style={{ width: `${job?.progress ?? 0}%` }} /></div>}
          {job && job.attempts > 1 && <p className="mt-2 text-xs text-warn">Attempt {job.attempts} of {job.maxAttempts}{job.error ? `: ${job.error}` : ''}</p>}
        </div>
      )}

      {status.status === 'failed' && (
        <div className="space-y-3 rounded-lg border border-danger/40 p-4" role="alert">
          <p className="font-medium text-danger">Transcription failed</p>
          {job?.error && <p className="text-sm text-muted">{job.error}</p>}
          <Button variant="ghost" onClick={retry}>Try again</Button>
        </div>
      )}

      {status.status === 'ready' && (
        <section aria-labelledby="transcript" className="space-y-3">
          <h2 id="transcript" className="font-display text-lg font-medium">Transcript</h2>
          {!segments ? <p className="text-sm text-muted" aria-busy="true">Loading transcript…</p> : segments.length === 0 ? (
            <EmptyState title="No speech found">The recording was processed but no speech was detected.</EmptyState>
          ) : (
            <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
              {segments.map((s) => (
                <li key={s.id} className="grid grid-cols-[3.5rem_1fr] gap-3 px-4 py-2.5">
                  <span className="pt-0.5 text-xs tabular-nums text-muted">{formatClock(s.startSec)}</span>
                  <p>
                    {s.text}
                    {s.language && <span className="ml-2 align-middle text-xs text-muted">{LANGUAGE_NAMES[s.language] ?? s.language}</span>}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-muted">Speaker names, playback and AI notes arrive in later phases. Machine transcripts can contain mistakes, especially with mixed languages.</p>
        </section>
      )}
    </div>
  );
}
