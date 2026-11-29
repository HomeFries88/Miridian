/**
 * Cross-device sync via a shared "sync code" — no sign-in, no Google OAuth.
 *
 * It talks straight to Supabase's REST API with the public anon key (plain
 * HTTPS, which the school network allows even though it blocks OAuth sign-in).
 * Both devices use the same secret code; the code is the key to one row in a
 * `sync_states` table. "Save to cloud" upserts the row, "Load from cloud" reads
 * it back. The code is the only secret, so it should be long and random.
 *
 * The real app reads VITE_SUPABASE_URL/ANON_KEY; the standalone build bakes the
 * same values in as VITE_SYNC_URL/KEY (so sync works even with sign-in disabled).
 */
import type { PersistedState } from '../types';

const SYNC_URL = ((import.meta.env.VITE_SYNC_URL || import.meta.env.VITE_SUPABASE_URL || '') as string).replace(/\/$/, '');
const SYNC_KEY = (import.meta.env.VITE_SYNC_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '') as string;

/** True when a Supabase endpoint + key are available for syncing. */
export const syncConfigured = () => Boolean(SYNC_URL && SYNC_KEY);

const headers = (extra?: Record<string, string>) => ({
  apikey: SYNC_KEY,
  Authorization: `Bearer ${SYNC_KEY}`,
  'Content-Type': 'application/json',
  ...extra,
});

const CODE_KEY = 'eisen.synccode';

/** The sync code is stored per-device (never inside the synced data itself). */
export const getSyncCode = (): string => {
  try {
    return localStorage.getItem(CODE_KEY) || '';
  } catch {
    return '';
  }
};
export const setSyncCode = (code: string): void => {
  try {
    if (code) localStorage.setItem(CODE_KEY, code);
    else localStorage.removeItem(CODE_KEY);
  } catch {
    /* ignore */
  }
};

/** A fresh, hard-to-guess sync code. */
export const newSyncCode = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const s = Array.from(bytes, (b) => b.toString(36)).join('').replace(/[^a-z0-9]/g, '');
  return `mir-${s.slice(0, 20)}`;
};

/** Upload the current data to the cloud under `code` (creates or overwrites). */
export async function cloudPush(code: string, data: PersistedState): Promise<void> {
  const res = await fetch(`${SYNC_URL}/rest/v1/sync_states?on_conflict=code`, {
    method: 'POST',
    headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify({ code, data, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(await friendlyError(res));
}

/** Download the data stored under `code`, or null if there's nothing there yet. */
export async function cloudPull(code: string): Promise<PersistedState | null> {
  const res = await fetch(`${SYNC_URL}/rest/v1/sync_states?code=eq.${encodeURIComponent(code)}&select=data`, {
    headers: headers(),
  });
  if (!res.ok) throw new Error(await friendlyError(res));
  const rows = (await res.json()) as { data: PersistedState }[];
  return rows?.[0]?.data ?? null;
}

// ── Community stats + presence ────────────────────────────────────────────────
// Aggregate, privacy-safe: a server function returns only COUNTS across everyone
// (never anyone's data), and presence is a random session id + timestamp.

export interface AppStats {
  users: number;
  assignments: number;
  online: number;
}

let sessionId = '';
const session = () => (sessionId ||= crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Mark this device as online (called periodically while the app is open). */
export async function heartbeat(): Promise<void> {
  if (!syncConfigured()) return;
  try {
    // Routed through a SECURITY DEFINER function so the presence table stays
    // fully locked down (anon never touches it directly).
    await fetch(`${SYNC_URL}/rest/v1/rpc/heartbeat`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ p_session: session() }),
    });
  } catch {
    /* best-effort; ignore */
  }
}

/** Aggregate community counts — just numbers, no one's data. Null if unavailable. */
export async function getStats(): Promise<AppStats | null> {
  if (!syncConfigured()) return null;
  try {
    const res = await fetch(`${SYNC_URL}/rest/v1/rpc/get_stats`, { method: 'POST', headers: headers(), body: '{}' });
    if (!res.ok) return null;
    const s = (await res.json()) as Partial<AppStats>;
    return { users: Number(s?.users) || 0, assignments: Number(s?.assignments) || 0, online: Number(s?.online) || 0 };
  } catch {
    return null;
  }
}

async function friendlyError(res: Response): Promise<string> {
  if (res.status === 404 || res.status === 400) return 'Sync table not set up yet — run the one-time SQL in Supabase (see setup).';
  if (res.status === 401 || res.status === 403) return 'The cloud rejected the request — check the sync table policies.';
  let detail = '';
  try {
    detail = ((await res.json()) as { message?: string })?.message ?? '';
  } catch {
    /* ignore */
  }
  return `Sync failed (${res.status})${detail ? `: ${detail}` : ''}.`;
}
