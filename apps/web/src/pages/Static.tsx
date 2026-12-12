import { EmptyState } from '../components/ui';

export function Planned({ title, phase, children }: { title: string; phase: number; children: string }) {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
      <EmptyState title={`Arrives in phase ${phase}`}>{children}</EmptyState>
    </div>
  );
}
