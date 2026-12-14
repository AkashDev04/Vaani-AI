import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatClock } from '../lib/api';
import { useRecorder } from '../components/useRecorder';
import { Button, ErrorText, Field, inputCls } from '../components/ui';

const MAX_MB = 200, MAX_REC_MIN = 120;
const CATEGORIES = ['student', 'business', 'client', 'interview', 'personal', 'other'];
const LANGS: [string, string][] = [['auto', 'Detect automatically'], ['mr', 'Marathi'], ['hi', 'Hindi'], ['en', 'English'], ['kn', 'Kannada']];

export default function NewRecording() {
  const nav = useNavigate();
  const rec = useRecorder(MAX_REC_MIN * 60);
  const [mode, setMode] = useState<'record' | 'upload'>('record');
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ title: '', category: 'other', language: 'auto', speakers: '', description: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null); // kept so a failed upload can retry

  const recordedFile = useMemo(() => {
    if (!rec.blob) return null;
    return new File([rec.blob], `recording.${rec.blob.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: rec.blob.type });
  }, [rec.blob]);
  const audio = mode === 'record' ? recordedFile : file;
  const previewUrl = useMemo(() => (recordedFile ? URL.createObjectURL(recordedFile) : null), [recordedFile]);

  const pickFile = (picked: File | null) => {
    setError(null);
    if (picked && picked.size > MAX_MB * 1024 * 1024) { setError(`That file is over ${MAX_MB} MB.`); return; }
    setFile(picked);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!audio) return setError(mode === 'record' ? 'Record something first.' : 'Choose an audio file.');
    setBusy(true); setError(null);
    try {
      let id = conversationId;
      if (!id) {
        const r = await api<{ conversation: { id: string } }>('/conversations', {
          method: 'POST', body: { title: f.title, category: f.category, description: f.description || undefined },
        });
        id = r.conversation.id;
        setConversationId(id);
      }
      const form = new FormData();
      form.append('language', f.language);
      if (f.speakers) form.append('expectedSpeakers', f.speakers);
      form.append('audio', audio, audio.name);
      await api(`/conversations/${id}/audio`, { method: 'POST', body: form });
      nav(`/conversations/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Try again.');
    } finally { setBusy(false); }
  };

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-8">
      <h1 className="font-display text-3xl font-bold tracking-tight">New recording</h1>

      <section className="space-y-4">
        <div className="flex gap-2" role="tablist">
          {(['record', 'upload'] as const).map((m) => (
            <Button key={m} type="button" role="tab" aria-selected={mode === m} variant={mode === m ? 'primary' : 'ghost'} onClick={() => setMode(m)}>
              {m === 'record' ? 'Record with microphone' : 'Upload a file'}
            </Button>
          ))}
        </div>

        {mode === 'record' ? (
          <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <p className="font-display text-3xl tabular-nums" aria-live="off">{formatClock(rec.elapsed)}</p>
            {rec.state === 'idle' && <Button type="button" onClick={rec.start}>Start recording</Button>}
            {rec.state === 'recording' && <Button type="button" variant="danger" onClick={rec.stop}>Stop</Button>}
            {rec.state === 'done' && (
              <div className="space-y-3">
                {previewUrl && <audio controls src={previewUrl} className="w-full" />}
                <Button type="button" variant="ghost" onClick={rec.reset}>Discard and record again</Button>
              </div>
            )}
            <ErrorText>{rec.error}</ErrorText>
            <p className="text-xs text-muted">Recording stops automatically after {MAX_REC_MIN} minutes.</p>
          </div>
        ) : (
          <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
            <input type="file" aria-label="Audio file" accept=".wav,.mp3,.m4a,.mp4,.webm,.ogg,.flac,audio/*" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} className="text-sm" />
            {file && <p className="text-sm text-muted">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>}
            <p className="text-xs text-muted">WAV, MP3, M4A, WebM, OGG or FLAC, up to {MAX_MB} MB.</p>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <Field label="Title"><input className={inputCls} required maxLength={160} value={f.title} onChange={set('title')} placeholder="Weekly project sync" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            <select className={inputCls} value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select>
          </Field>
          <Field label="Spoken language">
            <select className={inputCls} value={f.language} onChange={set('language')}>{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
        </div>
        <Field label="Number of speakers (optional)">
          <select className={inputCls} value={f.speakers} onChange={set('speakers')}>
            <option value="">Not sure</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Description (optional)"><textarea className={inputCls} rows={2} maxLength={2000} value={f.description} onChange={set('description')} /></Field>
        <p className="text-xs text-muted">If people switch languages mid-conversation, pick "Detect automatically". A single language you know is spoken usually gives better accuracy.</p>
      </section>

      <section className="space-y-3 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
          <span>Everyone in this conversation knows it is being recorded and has agreed. Recording laws differ by place.</span>
        </label>
        <p className="text-xs text-muted">Audio is kept in your own storage and transcribed on your machine. You can delete it permanently at any time. Vaani cannot record cellular calls: import a recording you already have.</p>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy || rec.state === 'recording'}>{busy ? 'Uploading…' : conversationId ? 'Retry upload' : 'Upload and transcribe'}</Button>
      </section>
    </form>
  );
}
