/**
 * Environment adapter. In a normal browser build (Vite / Vercel) everything
 * uses localStorage, Blob downloads and window.print(). When the page runs as
 * a published Claude artifact, it upgrades to the artifact's private per-user
 * database and its downloads capability.
 */
import type { PersistedState } from '../types';
import { getSupabase } from './supabase';

const KEY = 'eisen.v1';

type ClaudeRuntime = { use: (name: string) => Promise<any> };
const runtime = (): ClaudeRuntime | null => {
  const c = (globalThis as any).claude;
  return c && typeof c.use === 'function' ? c : null;
};

const inFrame = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

export function loadLocal(): PersistedState | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrate(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function migrate(data: any): PersistedState | null {
  if (!data || typeof data !== 'object' || !Array.isArray(data.assignments)) return null;
  // schemaVersion 1 is current; future migrations go here.
  return { ...data, schemaVersion: 1 } as PersistedState;
}

export type SaveStatus = 'local' | 'cloud' | 'error';

let cloudRef: any = null;
let writing = false;
let pending: PersistedState | null = null;

/** Try to connect the artifact's private per-user store. Resolves the remote copy if any. */
export async function connectCloud(): Promise<{ remote: PersistedState | null } | null> {
  const rt = runtime();
  if (!rt) return null;
  try {
    const [db, user] = await Promise.all([rt.use('db'), rt.use('user')]);
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    cloudRef = db.doc(`data/users/${id}/state`);
    const snap = await Promise.race([
      cloudRef.get(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10_000)),
    ]);
    const remote = (snap as any)?.exists ? migrate((snap as any).data()?.state) : null;
    return { remote };
  } catch {
    cloudRef = null;
    return null;
  }
}

async function flushCloud(onStatus: (s: SaveStatus) => void) {
  if (!cloudRef || writing || !pending) return;
  writing = true;
  const next = pending;
  pending = null;
  try {
    await cloudRef.set({ state: JSON.parse(JSON.stringify(next)), savedAt: new Date().toISOString() });
    onStatus('cloud');
  } catch (e: any) {
    onStatus('error');
    if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'not_granted') cloudRef = null;
  } finally {
    writing = false;
    if (pending) flushCloud(onStatus);
  }
}

export function save(state: PersistedState, onStatus: (s: SaveStatus) => void) {
  // Signed in: the cloud row is the source of truth. We deliberately do NOT mirror
  // to localStorage, so one account's data can never leak into another's on a
  // shared browser.
  if (cloudRef) {
    pending = state;
    flushCloud(onStatus);
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    onStatus('local');
  } catch {
    onStatus('error');
  }
}

export const hasCloud = () => !!cloudRef;

/**
 * Connect the signed-in user's private Supabase row as the cloud backend.
 * Returns their remote state (or null if they have none yet). RLS guarantees
 * this only ever touches the current user's own row.
 */
export async function connectSupabase(userId: string): Promise<{ remote: PersistedState | null } | null> {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.from('user_state').select('state').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    const remote = data?.state ? migrate(data.state) : null;
    // A minimal writer with the same shape flushCloud() expects.
    cloudRef = {
      set: async (payload: { state: PersistedState }) => {
        const { error: upErr } = await sb
          .from('user_state')
          .upsert({ user_id: userId, state: JSON.parse(JSON.stringify(payload.state)) }, { onConflict: 'user_id' });
        if (upErr) throw upErr;
      },
    };
    return { remote };
  } catch {
    cloudRef = null;
    return null;
  }
}

/** Drop the cloud backend (e.g. on sign-out) so saves fall back to local only. */
export function disconnectCloud() {
  cloudRef = null;
  pending = null;
}

/** Save a generated file. Returns a message for the UI. */
export async function downloadFile(filename: string, data: string): Promise<string> {
  const rt = runtime();
  if (rt) {
    try {
      const dl = await rt.use('downloads');
      if (dl) {
        await dl.save({ filename, data });
        return `Saved ${filename}`;
      }
    } catch (e: any) {
      if (e?.code === 'declined') return 'Download cancelled';
      if (e?.code === 'rate_limited') return 'Another download is waiting — try again in a moment';
    }
    if (inFrame) {
      const copied = await copyText(data);
      return copied ? `Downloads unavailable here — ${filename} copied to clipboard` : 'Downloads are unavailable in this view';
    }
  }
  const blob = new Blob([data], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return `Downloaded ${filename}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** True when window.print() will work (not inside a sandboxed artifact frame). */
export const canPrint = () => !inFrame;
