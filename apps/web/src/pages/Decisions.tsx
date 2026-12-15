import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type DecisionItem } from '../lib/api';
import { EmptyState, ErrorText } from '../components/ui';

export default function Decisions() {
  const [items, setItems] = useState<DecisionItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ items: DecisionItem[] }>('/decisions').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">Decisions</h1>
      <ErrorText>{error}</ErrorText>
      {!items ? <p className="text-sm text-muted" aria-busy="true">Loading…</p> : items.length === 0 ? (
        <EmptyState title="No decisions yet">Decisions found in your conversations appear here. Ideas that were only suggested are marked tentative.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {items.map((d) => (
            <li key={d.id} className="space-y-1 px-4 py-3">
              <p className="font-medium">{d.text} <span className={`ml-1 text-xs font-normal ${d.state === 'agreed' ? 'text-accent' : 'text-warn'}`}>{d.state === 'agreed' ? 'Agreed' : 'Tentative, not confirmed'}</span></p>
              {(d.proposedBy || d.context) && <p className="text-sm text-muted">{d.proposedBy && `Proposed by ${d.proposedBy}. `}{d.context}</p>}
              {d.evidenceQuote && <p className="text-sm italic text-muted">“{d.evidenceQuote}”</p>}
              <Link className="text-xs text-accent underline" to={`/conversations/${d.conversationId}?segment=${d.evidence[0]}`}>{d.conversationTitle ?? 'Conversation'}: see where it was said</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
