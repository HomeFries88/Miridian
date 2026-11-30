/**
 * Cross-device sync via a username + password — no sign-in flow, no email, no
 * OAuth (all blocked at school). The credentials are checked by SECURITY DEFINER
 * functions in Supabase: the password is bcrypt-hashed (pgcrypto) server-side and
 * never stored in plain text, and the accounts table is fully locked (RLS on, no
 * direct access). "Save to cloud" creates the account on first use or verifies the
 * password and overwrites; "Load from cloud" verifies and returns the data.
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

const USER_KEY = 'eisen.syncuser';

/** The sync username is remembered per-device (the password never is). */
export const getSyncUser = (): string => {
  try {
    return localStorage.getItem(USER_KEY) || '';
  } catch {
    return '';
  }
};
export const setSyncUser = (user: string): void => {
  try {
    if (user) localStorage.setItem(USER_KEY, user);
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
};

/** Create (first time) or overwrite the cloud copy for this username + password. */
export async function cloudSave(user: string, pass: string, data: PersistedState): Promise<void> {
  const res = await fetch(`${SYNC_URL}/rest/v1/rpc/sync_login_save`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ p_user: user, p_pass: pass, p_data: data }),
  });
  if (!res.ok) throw new Error(await friendlyError(res));
}

/** Send a feature request / bug report to the developer. `from` is the sync username if any. */
export async function submitFeedback(message: string, from: string): Promise<void> {
  const res = await fetch(`${SYNC_URL}/rest/v1/rpc/submit_feedback`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ p_message: message, p_from: from }),
  });
  if (!res.ok) throw new Error(await friendlyError(res));
}

/** Verify the username + password and return the stored data (null if empty). */
export async function cloudLoad(user: string, pass: string): Promise<PersistedState | null> {
  const res = await fetch(`${SYNC_URL}/rest/v1/rpc/sync_login_load`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ p_user: user, p_pass: pass }),
  });
  if (!res.ok) throw new Error(await friendlyError(res));
  const data = (await res.json()) as PersistedState | null;
  return data && typeof data === 'object' && Object.keys(data).length > 0 ? data : null;
}

// ── Community stats + presence ────────────────────────────────────────────────
// Aggregate, privacy-safe: a server function returns only COUNTS across everyone
// (never anyone's data), and presence is a random session id + timestamp.

export interface AppStats {
  users: number;
  assignments: number;
  online: number;
}

const DEVICE_KEY = 'eisen.deviceid';

/** A stable id for this browser (survives reloads and tabs). */
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'nostore';
  }
}

const hex32 = (s: string): string => {
  let out = '';
  for (let seed = 0; out.length < 32; seed++) {
    let h = (2166136261 ^ seed) >>> 0;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    out += (h >>> 0).toString(16).padStart(8, '0');
  }
  return out.slice(0, 32);
};
const asUuid = (h: string): string => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;

/**
 * A DETERMINISTIC presence id, so the "online" count is per-ACCOUNT, not per-tab:
 * keyed by the sync username when signed in (same account on any device → one id),
 * otherwise a stable per-browser device id. Reloads and extra tabs don't multiply.
 */
async function presenceId(): Promise<string> {
  const identity = `miridian:${getSyncUser().trim().toLowerCase() || deviceId()}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
      const hex = Array.from(new Uint8Array(buf).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
      return asUuid(hex);
    }
  } catch {
    /* fall through to the non-crypto hash */
  }
  return asUuid(hex32(identity));
}

/** Mark this account/device as online (called periodically while the app is open). */
export async function heartbeat(): Promise<void> {
  if (!syncConfigured()) return;
  try {
    // Routed through a SECURITY DEFINER function so the presence table stays
    // fully locked down (anon never touches it directly).
    await fetch(`${SYNC_URL}/rest/v1/rpc/heartbeat`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ p_session: await presenceId() }),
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
  let detail = '';
  try {
    detail = ((await res.json()) as { message?: string })?.message ?? '';
  } catch {
    /* ignore */
  }
  // The login functions raise human-readable messages (wrong password, etc.).
  if (detail && !/function|does not exist|schema cache/i.test(detail)) return detail;
  if (res.status === 404 || /function|schema cache/i.test(detail)) return 'This isn’t set up yet — run the one-time SQL in Supabase (see setup).';
  return `Sync failed (${res.status})${detail ? `: ${detail}` : ''}.`;
}
