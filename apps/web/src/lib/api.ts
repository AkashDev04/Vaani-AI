export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => { accessToken = t; };

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then(async (r) => {
      if (!r.ok) return false;
      accessToken = (await r.json()).accessToken;
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    credentials: 'include',
    headers: {
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/') && (await refresh())) return api<T>(path, init, false);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Request failed', data?.error?.code);
  return data as T;
}

export interface Speaker { speakerId: string; label: string; customName?: string; speakingSec: number; segmentCount: number }
export interface ConversationSummary {
  id: string; title: string; category: string; date: string; durationSec: number; status: string; speakers: Speaker[];
}
export interface Overview {
  totalConversations: number; totalDurationSec: number; processing: number;
  tasks: { pending: number; inProgress: number; completed: number; overdue: number };
  recentConversations: ConversationSummary[];
  recentDecisions: { id: string; text: string; state: 'agreed' | 'tentative'; conversationId: string }[];
}

export const formatDuration = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
};
