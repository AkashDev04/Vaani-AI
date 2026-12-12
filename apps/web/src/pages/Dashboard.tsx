import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDuration, type Overview } from '../lib/api';
import { Button, EmptyState, ErrorText, TurnStrip } from '../components/ui';

export default function Dashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Overview>('/analytics/overview').then(setData).catch((e) => setError(e.message)); }, []);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <p className="text-sm text-muted" aria-busy="true">Loading your dashboard…</p>;

  const stats: [string, string][] = [
    ['Conversations', String(data.totalConversations)],
    ['Recorded', formatDuration(data.totalDurationSec)],
    ['Open tasks', String(data.tasks.pending + data.tasks.inProgress)],
    ['Overdue', String(data.tasks.overdue)],
    ['Completed', String(data.tasks.completed)],
    ['Processing', String(data.processing)],
  ];

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">What was said, decided and still open.</p>
        </div>
        <Link to="/new"><Button>New recording</Button></Link>
      </header>

      <dl className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
        {stats.map(([k, v]) => (
          <div key={k} className="px-4 py-3"><dt className="text-xs text-muted">{k}</dt><dd className="font-display text-2xl font-bold">{v}</dd></div>
        ))}
      </dl>

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="recent">
          <h2 id="recent" className="mb-3 font-display text-lg font-medium">Recent conversations</h2>
          {data.recentConversations.length === 0 ? (
            <EmptyState title="No conversations yet" action={<Link to="/new"><Button variant="ghost">Add your first recording</Button></Link>}>
              Record or upload a conversation and it will appear here with its speakers, notes and tasks.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {data.recentConversations.map((c) => (
                <li key={c.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link to={`/conversations/${c.id}`} className="truncate font-medium hover:text-accent">{c.title}</Link>
                    <p className="shrink-0 text-xs text-muted">{c.status} · {formatDuration(c.durationSec)}</p>
                  </div>
                  <TurnStrip speakers={c.speakers} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="decisions">
          <h2 id="decisions" className="mb-3 font-display text-lg font-medium">Recent decisions</h2>
          {data.recentDecisions.length === 0 ? (
            <EmptyState title="No decisions captured">Decisions appear once a conversation has been analysed. Each one links back to what was said.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {data.recentDecisions.map((d) => (
                <li key={d.id} className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
                  <p>{d.text}</p>
                  <p className={`mt-1 text-xs ${d.state === 'agreed' ? 'text-accent' : 'text-warn'}`}>{d.state === 'agreed' ? 'Agreed' : 'Tentative'}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
