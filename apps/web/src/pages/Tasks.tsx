import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type TaskItem } from '../lib/api';
import { EmptyState, ErrorText } from '../components/ui';

export default function Tasks() {
  const [items, setItems] = useState<TaskItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ items: TaskItem[] }>('/tasks').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []);

  const toggle = useCallback(async (t: TaskItem) => {
    const status = t.status === 'completed' ? 'pending' : 'completed';
    try {
      await api(`/tasks/${t.id}`, { method: 'PATCH', body: { status } });
      setItems((cur) => cur && cur.map((x) => (x.id === t.id ? { ...x, status } : x)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the task'); }
  }, []);

  const row = (t: TaskItem) => (
    <li key={t.id} className="flex gap-3 px-4 py-3">
      <input type="checkbox" className="mt-1.5" checked={t.status === 'completed'} onChange={() => toggle(t)} aria-label={`Mark "${t.title}" complete`} />
      <div className="min-w-0">
        <p className={t.status === 'completed' ? 'text-muted line-through' : 'font-medium'}>{t.title}</p>
        <p className="text-sm text-muted">
          {t.assignee ?? 'Unassigned'} · {t.dueDate ? `Due ${new Date(t.dueDate).toLocaleDateString()}` : t.dueText ? `Deadline said: "${t.dueText}"` : 'No deadline stated'} · {t.priority} priority
        </p>
        {t.evidenceQuote && <p className="mt-1 text-sm italic text-muted">“{t.evidenceQuote}”</p>}
        <Link className="text-xs text-accent underline" to={`/conversations/${t.conversationId}?segment=${t.evidence[0]}`}>{t.conversationTitle ?? 'Conversation'}: see where it was said</Link>
      </div>
    </li>
  );
  const open = items?.filter((t) => t.status !== 'completed') ?? [], done = items?.filter((t) => t.status === 'completed') ?? [];
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">Tasks</h1>
      <ErrorText>{error}</ErrorText>
      {!items ? <p className="text-sm text-muted" aria-busy="true">Loading…</p> : items.length === 0 ? (
        <EmptyState title="No tasks yet">Open a transcribed conversation and generate notes. Tasks found in it appear here, each linked to where it was said.</EmptyState>
      ) : (
        <>
          <section className="space-y-2"><h2 className="font-display text-lg font-medium">Open ({open.length})</h2>
            {open.length ? <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{open.map(row)}</ul> : <p className="text-sm text-muted">Nothing open.</p>}</section>
          {done.length > 0 && <section className="space-y-2"><h2 className="font-display text-lg font-medium">Completed ({done.length})</h2>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">{done.map(row)}</ul></section>}
        </>
      )}
    </div>
  );
}
