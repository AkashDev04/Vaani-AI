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
      ...(init.body !== undefined && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body),
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/') && (await refresh())) return api<T>(path, init, false);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? 'Request failed', data?.error?.code);
  return data as T;
}

export interface Speaker { speakerId: string; label: string; customName?: string; speakingSec: number; segmentCount: number }
export interface ConversationSummary {
  id: string; title: string; category: string; date: string; durationSec: number; status: string; speakers: Speaker[]; languages?: string[]; diarizationStatus?: 'pending' | 'done' | 'skipped' | 'failed'; diarizationError?: string;
}
export interface TranscriptSegment {
  id: string; idx: number; startSec: number; endSec: number; speakerId?: string; language?: string;
  text: string; originalText?: string; edited: boolean; confidence?: number;
}
export interface JobInfo { status: string; attempts: number; maxAttempts: number; progress: number; stage?: string; error?: string }
export interface StatusResponse { status: string; job: JobInfo | null }
export interface AnalyticsSpeaker { speakerId: string; label: string; customName?: string; speakingSec: number; percentage: number; segmentCount: number; turnCount: number }
export interface Analytics {
  durationSec: number; speakers: AnalyticsSpeaker[]; totalSpeechSec: number; unassignedSec: number; silenceSec: number;
  speakerChanges: number; timeline: { s: number; e: number; sp: string | null }[];
}
export const speakerName = (s: { label: string; customName?: string }) => s.customName || s.label;
export const speakerColor = (i: number) => `var(--s${(i % 5) + 1})`;
export const formatClock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
export const LANGUAGE_NAMES: Record<string, string> = { mr: 'Marathi', hi: 'Hindi', en: 'English', kn: 'Kannada' };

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
