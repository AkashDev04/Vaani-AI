import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAsync, useAuth } from '../auth/AuthContext';
import { Button, ErrorText, Field, inputCls } from '../components/ui';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth();
  const { error, busy, run } = useAsync();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  if (user) return <Navigate to="/" replace />;
  const isLogin = mode === 'login';
  const submit = (e: FormEvent) => { e.preventDefault(); run(() => (isLogin ? login(f.email, f.password) : register(f.name, f.email, f.password))); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="grid min-h-screen place-items-center px-5">
      <div className="w-full max-w-sm">
        <p className="font-display text-3xl font-bold tracking-tight">Vaani<span className="text-accent"> AI</span></p>
        <p className="mt-1 text-sm text-muted">Conversations in Marathi, Hindi, Kannada and English, turned into notes and tasks you can check.</p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          {!isLogin && <Field label="Name"><input className={inputCls} required value={f.name} onChange={set('name')} autoComplete="name" /></Field>}
          <Field label="Email"><input className={inputCls} type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></Field>
          <Field label="Password"><input className={inputCls} type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete={isLogin ? 'current-password' : 'new-password'} /></Field>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy} className="w-full">{isLogin ? 'Sign in' : 'Create account'}</Button>
        </form>
        <p className="mt-6 text-sm text-muted">
          {isLogin ? 'New here? ' : 'Already have an account? '}
          <Link className="text-accent underline" to={isLogin ? '/register' : '/login'}>{isLogin ? 'Create an account' : 'Sign in'}</Link>
        </p>
      </div>
    </div>
  );
}
