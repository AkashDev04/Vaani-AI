import { EmptyState } from '../components/ui';

export function Planned({ title, phase, children }: { title: string; phase: number; children: string }) {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
      <EmptyState title={`Arrives in phase ${phase}`}>{children}</EmptyState>
    </div>
  );
}

export function NewRecording() {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight">New recording</h1>
      <EmptyState title="Recording and upload arrive in phase 2">
        Browser recording, audio upload and transcription are built next.
      </EmptyState>
      <section className="max-w-prose space-y-2 text-sm text-muted">
        <h2 className="font-display text-lg font-medium text-ink">Before you record</h2>
        <p>Tell everyone in the conversation that it is being recorded, and get their consent. Laws on recording differ by place.</p>
        <p>Vaani cannot record cellular calls. Import a recording you already have, or record with a microphone near the speakerphone.</p>
      </section>
    </div>
  );
}
