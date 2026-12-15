import { useState } from 'react';
import { formatClock, speakerName, type Claim, type NotesResponse, type Speaker, type TaskItem, type TranscriptSegment } from '../lib/api';
import { Button, EmptyState } from './ui';

interface Props {
  data: NotesResponse;
  segments: TranscriptSegment[] | null;
  speakers: Speaker[];
  busy: boolean;
  onSeek: (sec: number, segmentId: string) => void;
  onGenerate: (lang: 'en' | 'original') => void;
  onTaskStatus: (id: string, status: TaskItem['status']) => void;
}

/** Timestamp chips for the transcript lines behind an item. Click one to read the exact lines and play them. */
export function Evidence({ ids, segments, speakers, onSeek }: { ids: string[]; segments: TranscriptSegment[] | null; speakers: Speaker[]; onSeek: Props['onSeek'] }) {
  const [open, setOpen] = useState(false);
  const rows = ids.map((id) => segments?.find((s) => s.id === id)).filter(Boolean) as TranscriptSegment[];
  if (!rows.length) return null;
  const who = (sid?: string) => { const sp = speakers.find((s) => s.speakerId === sid); return sp ? speakerName(sp) : 'Unknown'; };
  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">Evidence</span>
        {rows.map((r) => (
          <button key={r.id} onClick={() => { setOpen(true); onSeek(r.startSec, r.id); }} aria-label={`Play from ${formatClock(r.startSec)}`}
            className="rounded border border-line px-1.5 text-xs tabular-nums text-accent hover:bg-bg">{formatClock(r.startSec)}</button>
        ))}
        <button className="text-xs text-muted underline hover:text-ink" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide lines' : 'Show lines'}</button>
      </div>
      {open && (
        <ul className="mt-1 space-y-1 border-l-2 border-line pl-3 text-sm text-muted">
          {rows.map((r) => <li key={r.id}><span className="text-xs tabular-nums">{formatClock(r.startSec)} {who(r.speakerId)}:</span> {r.text}</li>)}
        </ul>
      )}
    </div>
  );
}

export default function NotesView({ data, segments, speakers, busy, onSeek, onGenerate, onTaskStatus }: Props) {
  const [lang, setLang] = useState<'en' | 'original'>('en');
  const { note, notesStatus } = data;
  const active = notesStatus === 'queued' || notesStatus === 'processing';
  const ev = (ids: string[]) => <Evidence ids={ids} segments={segments} speakers={speakers} onSeek={onSeek} />;
  const list = (title: string, items: Claim[], empty?: string) => (
    <section aria-label={title} className="space-y-2">
      <h3 className="font-display text-lg font-medium">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-muted">{empty ?? 'None found.'}</p> : (
        <ul className="space-y-3">{items.map((c, i) => <li key={i}><p>{c.speaker && <span className="text-muted">{c.speaker}: </span>}{c.text}</p>{ev(c.evidence)}</li>)}</ul>
      )}
    </section>
  );
  const taskDue = (t: TaskItem) => t.dueDate ? `Due ${new Date(t.dueDate).toLocaleDateString()}${t.dueText ? ` ("${t.dueText}")` : ''}` : t.dueText ? `Deadline said: "${t.dueText}"` : 'No deadline stated';

  return (
    <div className="space-y-8">
      <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Notes language" className="rounded-md border border-line bg-surface px-3 py-2 text-sm" value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'original')} disabled={active}>
            <option value="en">Notes in English</option><option value="original">Notes in the conversation's language</option>
          </select>
          <Button onClick={() => onGenerate(lang)} disabled={busy || active}>{note ? 'Regenerate notes' : 'Generate notes'}</Button>
        </div>
        <p className="text-xs text-muted">Only the transcript text (with your corrections and speaker names) is sent to Google's Gemini API. Audio is never sent. Check Google's terms for how free-tier data may be used before sending anything sensitive.</p>
      </div>

      {active && (
        <div className="rounded-lg border border-line bg-surface p-4" role="status">
          <p className="font-medium">{notesStatus === 'queued' ? 'Waiting for the worker' : 'Writing notes'}</p>
          {notesStatus === 'queued' && <p className="text-sm text-muted">The worker needs <code>GEMINI_API_KEY</code> in <code>.env</code>. This page updates by itself.</p>}
        </div>
      )}
      {notesStatus === 'failed' && <div className="rounded-lg border border-danger/40 p-4 text-sm" role="alert"><p className="font-medium text-danger">Notes failed</p><p className="text-muted">{data.notesError ?? 'Unknown error'}</p></div>}
      {note && data.notesStale && (
        <div className="rounded-lg border border-warn/50 p-4 text-sm" role="status">
          <p className="font-medium text-warn">These notes are out of date</p>
          <p className="text-muted">The transcript or speaker names changed after they were written. Regenerate to include your corrections. Tasks you edited are kept.</p>
        </div>
      )}

      {!note && !active && notesStatus !== 'failed' && <EmptyState title="No notes yet">Generate notes to get a summary, decisions, tasks and open questions, each linked to the lines they came from.</EmptyState>}

      {note && (
        <>
          {note.droppedItems > 0 && <p className="text-xs text-muted">{note.droppedItems} AI-suggested item{note.droppedItems > 1 ? 's were' : ' was'} removed because {note.droppedItems > 1 ? 'they' : 'it'} could not be matched to the transcript.</p>}
          <section aria-label="Executive summary" className="space-y-2">
            <h3 className="font-display text-lg font-medium">Executive summary</h3>
            <p className="max-w-prose">{note.summary.text}</p>
            {ev(note.summary.evidence)}
          </section>
          {list('Main topics', note.topics)}
          {list('Key takeaways', note.takeaways)}

          <section aria-label="Decisions" className="space-y-2">
            <h3 className="font-display text-lg font-medium">Decisions</h3>
            {data.decisions.length === 0 ? <p className="text-sm text-muted">No decisions found.</p> : (
              <ul className="space-y-3">{data.decisions.map((d) => (
                <li key={d.id}>
                  <p>{d.text} <span className={`ml-1 text-xs ${d.state === 'agreed' ? 'text-accent' : 'text-warn'}`}>{d.state === 'agreed' ? 'Agreed' : 'Tentative, not confirmed'}</span></p>
                  {(d.proposedBy || d.context) && <p className="text-sm text-muted">{d.proposedBy && `Proposed by ${d.proposedBy}. `}{d.context}</p>}
                  {ev(d.evidence)}
                </li>
              ))}</ul>
            )}
          </section>

          <section aria-label="Tasks" className="space-y-2">
            <h3 className="font-display text-lg font-medium">Tasks and action items</h3>
            {data.tasks.length === 0 ? <p className="text-sm text-muted">No tasks found.</p> : (
              <ul className="space-y-3">{data.tasks.map((t) => (
                <li key={t.id} className="flex gap-3">
                  <input type="checkbox" className="mt-1.5" checked={t.status === 'completed'} aria-label={`Mark "${t.title}" complete`} onChange={(e) => onTaskStatus(t.id, e.target.checked ? 'completed' : 'pending')} />
                  <div>
                    <p className={t.status === 'completed' ? 'text-muted line-through' : ''}>{t.title}</p>
                    <p className="text-sm text-muted">{t.assignee ?? 'Unassigned'} · {taskDue(t)} · {t.priority} priority</p>
                    {ev(t.evidence)}
                  </div>
                </li>
              ))}</ul>
            )}
          </section>

          {list('Unresolved questions', note.questions)}
          {list('Follow-ups', note.followUps)}
          {list('Important statements', note.quotes)}
          <p className="text-xs text-muted">Written by {note.model ?? 'an AI model'} on {new Date(note.generatedAt).toLocaleString()}. Evidence shows the lines each item is based on. Open them to check, because AI notes can be wrong.</p>
        </>
      )}
    </div>
  );
}
