import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setAccessToken } from '../lib/api';

interface User { id: string; email: string; name: string }
interface AuthState {
  user: User | null; loading: boolean;
  login(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  deleteAccount(password: string): Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);
type AuthResponse = { user: User; accessToken: string };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<AuthResponse>('/auth/refresh', { method: 'POST' }, false)
      .then((r) => { setAccessToken(r.accessToken); setUser(r.user); })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const finish = (r: AuthResponse) => { setAccessToken(r.accessToken); setUser(r.user); };
  const clear = () => { setAccessToken(null); setUser(null); };

  const value = useMemo<AuthState>(() => ({
    user, loading,
    login: async (email, password) => finish(await api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } })),
    register: async (name, email, password) => finish(await api<AuthResponse>('/auth/register', { method: 'POST', body: { name, email, password } })),
    logout: async () => { await api('/auth/logout', { method: 'POST' }); clear(); },
    deleteAccount: async (password) => { await api('/auth/me', { method: 'DELETE', body: { password } }); clear(); },
  }), [user, loading]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};
export const useAsync = () => {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  }, []);
  return { error, busy, run };
};
