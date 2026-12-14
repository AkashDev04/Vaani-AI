import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { speakerColor, type Speaker } from '../lib/api';

export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-accent text-accent-ink hover:opacity-90',
    ghost: 'border border-line text-ink hover:bg-bg',
    danger: 'bg-danger text-white hover:opacity-90',
  }[variant];
  return <button {...p} className={`rounded-md px-4 py-2 text-sm font-medium transition-opacity disabled:opacity-50 ${styles} ${className}`} />;
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-sm"><span className="mb-1 block font-medium">{label}</span>{children}</label>
);
export const inputCls = 'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm placeholder:text-muted';

export const ErrorText = ({ children }: { children?: string | null }) =>
  children ? <p role="alert" className="text-sm text-danger">{children}</p> : null;

export const EmptyState = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
    <h3 className="font-display text-lg font-medium">{title}</h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** Proportional bar of speaking time per speaker, based on diarized duration (not word counts). */
export function TurnStrip({ speakers }: { speakers: Speaker[] }) {
  const total = speakers.reduce((a, s) => a + s.speakingSec, 0);
  if (!total) return <div className="h-1.5 rounded-full border border-dashed border-line" aria-label="No speaker data yet" />;
  return (
    <div className="flex h-1.5 gap-px overflow-hidden rounded-full" role="img"
      aria-label={speakers.map((s) => `${s.customName ?? s.label} ${Math.round((s.speakingSec / total) * 100)}%`).join(', ')}>
      {speakers.map((s, i) => (
        <div key={s.speakerId} style={{ width: `${(s.speakingSec / total) * 100}%`, background: speakerColor(i) }} />
      ))}
    </div>
  );
}
