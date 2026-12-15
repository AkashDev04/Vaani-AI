import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  api, formatClock, formatDuration, LANGUAGE_NAMES, speakerColor, speakerName,
  type Analytics, type ConversationSummary, type NotesResponse, type StatusResponse, type TranscriptSegment,
} from '../lib/api';
import NotesView from '../components/NotesView';
import SpeakerAnalytics from '../components/SpeakerAnalytics';
import { Button, EmptyState, ErrorText, inputCls } from '../components/ui';

const ACTIVE = ['queued', 'processing'];

export default function ConversationDetail() {
  const { id } = useParams();
  const [convo, setConvo] = useState<ConversationSummary | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[] | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [tab, setTab] = useState<'notes' | 'transcript' | 'analytics'>('transcript');
  const [notes, setNotes] = useState<NotesResponse | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const target = params.get('segment');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const resume = useRef<{ t: number; tries: number }>({ t: -1, tries: 0 });

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong');
  const loadConvo = useCallback(async () => setConvo((await api<{ conversation: ConversationSummary }>(`/conversations/${id}`)).conversation), [id]);
  const loadAnalytics = useCallback(async () => setAnalytics(await api<Analytics>(`/conversations/${id}/analytics`)), [id]);
  const loadNotes = useCallback(async () => setNotes(await api<NotesResponse>(`/conversations/${id}/notes`)), [id]);
  const loadAudio = useCallback(async () => setAudioUrl((await api<{ url: string }>(`/conversations/${id}/audio-url`, { method: 'POST' })).url), [id]);

  const refresh = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([
        api<{ conversation: ConversationSummary }>(`/conversations/${id}`),
        api<StatusResponse>(`/conversations/${id}/status`),
      ]);
      setConvo(c.conversation); setStatus(s); setError(null);
      if (s.status === 'ready') {
        const [seg] = await Promise.all([api<{ items: TranscriptSegment[] }>(`/conversations/${id}/segments`), loadAnalytics(), loadNotes()]);
        setSegments(seg.items);
      }
    } catch (e) { fail(e); }
  }, [id, loadAnalytics, loadNotes]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const notesActive = status?.notes?.status === 'queued' || status?.notes?.status === 'processing';
    if (!status || !(ACTIVE.includes(status.status) || notesActive)) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [status, refresh]);
  useEffect(() => { if (status?.status === 'ready' && !audioUrl) loadAudio().catch(fail); }, [status?.status, audioUrl, loadAudio]);

  useEffect(() => {
    if (!target || !segments) return;
    setTab('transcript'); setHighlight(target);
    const t = setTimeout(() => document.getElementById(`seg-${target}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
    return () => clearTimeout(t);
  }, [target, segments]);

  const seekTo = (sec: number, segId: string) => { setHighlight(segId); seek(sec); };
  const generate = async (notesLanguage: 'en' | 'original') => {
    setBusy(true);
    try { await api(`/conversations/${id}/notes/generate`, { method: 'POST', body: { notesLanguage } }); await Promise.all([refresh(), loadNotes()]); setError(null); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };
  const setTaskStatus = async (taskId: string, status: 'pending' | 'in_progress' | 'completed') => {
    try {
      await api(`/tasks/${taskId}`, { method: 'PATCH', body: { status } });
      setNotes((n) => n && { ...n, tasks: n.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)) });
    } catch (e) { fail(e); }
  };

  const seek = (sec: number) => { const a = audioRef.current; if (a) { a.currentTime = sec; a.play().catch(() => undefined); } };
  // The signed audio link lasts 15 minutes: on an error, fetch a fresh one and continue from the same position.
  const onAudioError = () => {
    if (resume.current.tries >= 2) return;
    resume.current = { t: audioRef.current?.currentTime ?? 0, tries: resume.current.tries + 1 };
    loadAudio().catch(fail);
  };

  const patchSegment = async (segId: string, body: { text?: string | null; speakerId?: string | null }) => {
    try {
      const r = await api<{ segment: Partial<TranscriptSegment> }>(`/conversations/${id}/segments/${segId}`, { method: 'PATCH', body });
      setSegments((cur) => cur && cur.map((s) => (s.id === segId ? { ...s, ...r.segment } : s)));
      if (body.speakerId !== undefined) await Promise.all([loadConvo(), loadAnalytics()]);
      loadNotes().catch(() => undefined);
      setEditing(null); setError(null);
    } catch (e) { fail(e); }
  };
  const speakerCall = async (path: string, method: string, body?: unknown) => {
    try { await api(`/conversations/${id}/speakers${path}`, { method, body }); await Promise.all([loadConvo(), loadAnalytics(), loadNotes()]); setError(null); } catch (e) { fail(e); }
  };
  const post = async (path: string) => { try { await api(`/conversations/${id}/${path}`, { method: 'POST' }); await refresh(); } catch (e) { fail(e); } };

  if (error && !convo) return <div className="space-y-3"><ErrorText>{error}</ErrorText><Link className="text-accent underline" to="/conversations">Back to conversations</Link></div>;
  if (!convo || !status) return <p className="text-sm text-muted" aria-busy="true">Loading…</p>;

  const job = status.job;
  const speakers = convo.speakers ?? [];
  const colorOf = (sid?: string) => { const i = speakers.findIndex((s) => s.speakerId === sid); return i >= 0 ? speakerColor(i) : 'var(--line)'; };
  const activeIdx = segments ? segments.findIndex((s) => now >= s.startSec && now < s.endSec) : -1;

  return (
    <div className="space-y-6">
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
          <p className="font-medium">{status.status === 'queued' ? 'Waiting for the transcription worker' : job?.stage === 'diarizing' ? 'Detecting speakers' : 'Transcribing'}</p>
          {status.status === 'queued' && <p className="text-sm text-muted">Start it on your machine with <code>python -m app.worker</code> in services/ai-worker. This page updates by itself.</p>}
          {status.status === 'processing' && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-[width]" style={{ width: `${job?.progress ?? 0}%` }} /></div>}
          {job && job.attempts > 1 && <p className="mt-2 text-xs text-warn">Attempt {job.attempts} of {job.maxAttempts}{job.error ? `: ${job.error}` : ''}</p>}
        </div>
      )}

      {status.status === 'failed' && (
        <div className="space-y-3 rounded-lg border border-danger/40 p-4" role="alert">
          <p className="font-medium text-danger">Transcription failed</p>
          {job?.error && <p className="text-sm text-muted">{job.error}</p>}
          <Button variant="ghost" onClick={() => post('retry')}>Try again</Button>
        </div>
      )}

      {status.status === 'ready' && (
        <>
          {audioUrl && (
            <audio ref={audioRef} controls preload="metadata" src={audioUrl} className="w-full" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => { if (resume.current.t >= 0) { e.currentTarget.currentTime = resume.current.t; resume.current.t = -1; } }} onError={onAudioError} />
          )}

          {(convo.diarizationStatus === 'skipped' || convo.diarizationStatus === 'failed') && (
            <div className="space-y-2 rounded-lg border border-line bg-surface p-4 text-sm" role="status">
              <p className="font-medium">{convo.diarizationStatus === 'failed' ? 'Speaker detection failed' : 'Speaker detection did not run'}</p>
              {convo.diarizationError && <p className="text-muted">{convo.diarizationError}</p>}
              <Button variant="ghost" onClick={() => post('reprocess')}>Run again</Button>
              <p className="text-xs text-muted">Running again redoes the transcript too, so it is only allowed before you make corrections.</p>
            </div>
          )}

          <div className="flex gap-2" role="tablist">
            {(['notes', 'transcript', 'analytics'] as const).map((t) => (
              <Button key={t} role="tab" aria-selected={tab === t} variant={tab === t ? 'primary' : 'ghost'} onClick={() => setTab(t)}>{t === 'notes' ? 'AI notes' : t === 'transcript' ? 'Transcript' : 'Speaker analytics'}</Button>
            ))}
          </div>

          {tab === 'notes' ? (notes ? <NotesView data={notes} segments={segments} speakers={speakers} busy={busy} onSeek={seekTo} onGenerate={generate} onTaskStatus={setTaskStatus} /> : <p className="text-sm text-muted" aria-busy="true">Loading…</p>)
            : tab === 'analytics' ? (analytics ? <SpeakerAnalytics data={analytics} onSeek={seek} /> : <p className="text-sm text-muted" aria-busy="true">Loading…</p>) : (
            <div className="space-y-6">
              {speakers.length > 0 && (
                <section aria-labelledby="speakers" className="space-y-2">
                  <h2 id="speakers" className="font-display text-lg font-medium">Speakers</h2>
                  <ul className="flex flex-wrap gap-3">
                    {speakers.map((s, i) => (
                      <li key={s.speakerId} className="flex items-center gap-2">
                        <span aria-hidden className="size-3 rounded-full" style={{ background: speakerColor(i) }} />
                        <input aria-label={`Rename ${s.label}`} defaultValue={speakerName(s)} className={`${inputCls} !w-36`} maxLength={60}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v === speakerName(s)) return;
                            if (!v || v === s.label) speakerCall(`/${s.speakerId}`, 'PATCH', { customName: null }); else speakerCall(`/${s.speakerId}`, 'PATCH', { customName: v });
                          }} />
                      </li>
                    ))}
                    <li><Button variant="ghost" onClick={() => speakerCall('', 'POST')}>Add speaker</Button></li>
                  </ul>
                </section>
              )}

              <section aria-labelledby="transcript" className="space-y-3">
                <h2 id="transcript" className="font-display text-lg font-medium">Transcript</h2>
                {!segments ? <p className="text-sm text-muted" aria-busy="true">Loading transcript…</p> : segments.length === 0 ? (
                  <EmptyState title="No speech found">The recording was processed but no speech was detected.</EmptyState>
                ) : (
                  <ol className="divide-y divide-line rounded-lg border border-line bg-surface">
                    {segments.map((s, i) => (
                      <li key={s.id} id={`seg-${s.id}`} className={`flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5 ${s.id === highlight ? 'bg-accent/15' : i === activeIdx ? 'bg-bg' : ''}`} aria-current={i === activeIdx || undefined}>
                        <button className="w-12 pt-0.5 text-left text-xs tabular-nums text-accent" onClick={() => seek(s.startSec)} aria-label={`Play from ${formatClock(s.startSec)}`}>{formatClock(s.startSec)}</button>
                        {speakers.length > 0 && (
                          <select aria-label="Speaker" value={s.speakerId ?? ''} style={{ borderLeft: `3px solid ${colorOf(s.speakerId)}` }}
                            className="w-36 rounded-md border border-line bg-surface px-2 py-1 text-xs"
                            onChange={(e) => patchSegment(s.id, { speakerId: e.target.value || null })}>
                            <option value="">Unassigned</option>
                            {speakers.map((sp) => <option key={sp.speakerId} value={sp.speakerId}>{speakerName(sp)}</option>)}
                          </select>
                        )}
                        <div className="min-w-[12rem] flex-1">
                          {editing === s.id ? (
                            <div className="space-y-2">
                              <textarea className={inputCls} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Edit transcript text" maxLength={5000} />
                              <div className="flex flex-wrap gap-2">
                                <Button onClick={() => patchSegment(s.id, { text: draft })} disabled={!draft.trim()}>Save</Button>
                                <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                                {s.edited && <Button variant="ghost" onClick={() => patchSegment(s.id, { text: null })}>Restore original</Button>}
                              </div>
                              {s.edited && <p className="text-xs text-muted">Original: {s.originalText}</p>}
                            </div>
                          ) : (
                            <p>
                              <button className="text-left" onClick={() => seek(s.startSec)}>{s.text}</button>
                              {s.edited && <span className="ml-2 text-xs text-accent">edited</span>}
                              {s.language && <span className="ml-2 text-xs text-muted">{LANGUAGE_NAMES[s.language] ?? s.language}</span>}
                              <button className="ml-2 text-xs text-muted underline hover:text-ink" onClick={() => { setEditing(s.id); setDraft(s.text); }}>Edit</button>
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="text-xs text-muted">Machine transcripts and speaker labels can be wrong, especially with mixed languages or overlapping voices. Correct anything you spot.</p>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
