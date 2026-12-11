import { useState } from 'react';
import { useAsync, useAuth } from '../auth/AuthContext';
import { Button, ErrorText, Field, inputCls } from '../components/ui';

export default function Settings() {
  const { user, logout, deleteAccount } = useAuth();
  const { error, busy, run } = useAsync();
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'light');
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');

  const pick = (t: string) => { document.documentElement.dataset.theme = t; localStorage.setItem('vaani-theme', t); setTheme(t); };

  return (
    <div className="max-w-xl space-y-10">
      <h1 className="font-display text-3xl font-bold tracking-tight">Settings</h1>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-medium">Account</h2>
        <p className="text-sm text-muted">{user?.name} · {user?.email}</p>
        <Button variant="ghost" onClick={() => run(logout)}>Sign out</Button>
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-medium">Theme</h2>
        <div className="flex gap-2">
          {['light', 'dark'].map((t) => (
            <Button key={t} variant={theme === t ? 'primary' : 'ghost'} aria-pressed={theme === t} onClick={() => pick(t)}>{t[0].toUpperCase() + t.slice(1)}</Button>
          ))}
        </div>
      </section>
      <section className="space-y-2 rounded-lg border border-danger/40 p-4">
        <h2 className="font-display text-lg font-medium text-danger">Delete account</h2>
        <p className="text-sm text-muted">Permanently deletes your account, audio, transcripts, notes, tasks and decisions. This cannot be undone.</p>
        {!confirming ? <Button variant="danger" onClick={() => setConfirming(true)}>Delete my account</Button> : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => deleteAccount(password)); }}>
            <Field label="Enter your password to confirm"><input className={inputCls} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
            <ErrorText>{error}</ErrorText>
            <div className="flex gap-2">
              <Button type="submit" variant="danger" disabled={busy}>Delete everything</Button>
              <Button type="button" variant="ghost" onClick={() => { setConfirming(false); setPassword(''); }}>Cancel</Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
