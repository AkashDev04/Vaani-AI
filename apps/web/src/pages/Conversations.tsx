import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDuration, type ConversationSummary } from '../lib/api';
import { Button, EmptyState, ErrorText, inputCls, TurnStrip } from '../components/ui';

const CATEGORIES = ['student', 'business', 'client', 'interview', 'personal', 'other'];

export default function Conversations() {
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (category) p.set('category', category);
    api<{ items: ConversationSummary[] }>(`/conversations?${p}`).then((r) => { setItems(r.items); setError(null); }).catch((e) => setError(e.message));
  }, [q, category]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const remove = async (id: string) => {
    try { await api(`/conversations/${id}`, { method: 'DELETE' }); setConfirming(null); load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Delete failed'); }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">Conversations</h1>
      <div className="flex flex-wrap gap-3">
        <input className={`${inputCls} max-w-xs`} placeholder="Search titles" aria-label="Search titles" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputCls} max-w-[11rem]`} aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
        </select>
      </div>
      <ErrorText>{error}</ErrorText>
      {!items ? <p className="text-sm text-muted" aria-busy="true">Loading…</p> : items.length === 0 ? (
        <EmptyState title={q || category ? 'No matches' : 'Nothing here yet'} action={<Link to="/new"><Button variant="ghost">New recording</Button></Link>}>
          {q || category ? 'Try a different search or clear the filters.' : 'Your recorded and uploaded conversations will be listed here.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((c) => (
            <li key={c.id} className="space-y-2 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/conversations/${c.id}`} className="block truncate font-medium hover:text-accent">{c.title}</Link>
                  <p className="text-xs text-muted">{new Date(c.date).toLocaleDateString()} · {c.category} · {c.status} · {formatDuration(c.durationSec)}</p>
                </div>
                {confirming === c.id ? (
                  <div className="flex shrink-0 items-center gap-2 text-sm">
                    <span className="text-muted">Delete audio, transcript and notes permanently?</span>
                    <Button variant="danger" onClick={() => remove(c.id)}>Delete forever</Button>
                    <Button variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
                  </div>
                ) : <Button variant="ghost" onClick={() => setConfirming(c.id)}>Delete</Button>}
              </div>
              <TurnStrip speakers={c.speakers} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
