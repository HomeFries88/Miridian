/**
 * Automatic sync across devices for the username + password account.
 *
 * Sign in once per device → the server hands back a random device key (the
 * password is never stored). After that:
 *  - every real local edit is uploaded ~2 s later (debounced);
 *  - other devices' changes are pulled every 20 s while the app is visible, and
 *    immediately when you come back to the tab or reconnect;
 *  - on startup (and after Google swaps data in) there's a full check.
 *
 * Every upload says which server version it was based on; the server refuses it
 * if someone else saved first. Whenever two copies differ they're merged with the
 * "newest change wins, per item" rule in merge.ts — which is safe to apply at any
 * time, so nothing depends on remembering what was synced before. Each open tab
 * behaves as its own device; tabs only share the sign-in.
 *
 * The only question ever asked: the first sign-in on a device that already has its
 * own assignments, when the account has different ones (combine, or keep one).
 */
import { useSyncExternalStore } from 'react';
import { actions, markSamplesDone, onLocalChange } from '../store';
import { migrate } from './platform';
import { merge, sameContent, scrubSamples } from './merge';
import { rpc, setSyncUser, syncConfigured } from './sync';
import type { PersistedState } from '../types';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error' | 'conflict';

interface Session {
  user: string;
  token: string;
  rev: number; // the server version this tab last matched
  dirty: boolean; // local edits not yet uploaded
}

/** First sign-in where both this device and the account have their own data. */
export interface Conflict {
  rev: number;
  data: PersistedState;
  localCount: number;
  remoteCount: number;
}

export interface SyncSnapshot {
  status: SyncStatus;
  user: string | null;
  lastSynced: number | null;
  error: string;
  conflict: Conflict | null;
}

const KEY = 'eisen.sync';
const PUSH_DELAY = 2000;
const POLL_EVERY = 20_000;

function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    // Never trust a saved version number: another tab may have written it alongside
    // different data. rev -1 means "unknown" — the first upload is refused and merged.
    return s && typeof s.token === 'string' && typeof s.user === 'string' ? { dirty: false, ...s, rev: -1 } : null;
  } catch {
    return null;
  }
}
function saveSession() {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked — sync still works for this visit */
  }
}

let session: Session | null = loadSession();
let snap: SyncSnapshot = { status: session ? 'synced' : 'off', user: session?.user ?? null, lastSynced: null, error: '', conflict: null };
const listeners = new Set<() => void>();
function update(patch: Partial<SyncSnapshot>) {
  snap = { ...snap, ...patch, user: session?.user ?? null };
  listeners.forEach((l) => l());
}

export const getAutoSync = (): SyncSnapshot => snap;

export function useAutoSync(): SyncSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
  );
}

// One sync step at a time, in order.
let chain: Promise<void> = Promise.resolve();
const serial = (fn: () => Promise<void>) => (chain = chain.then(fn, fn));

let changeSeq = 0;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
const paused = () => !session || !syncConfigured() || snap.conflict != null;

const real = (d: PersistedState) => d.assignments.filter((a) => !a.id.startsWith('sample-'));
const asData = (raw: unknown): PersistedState | null => {
  const d = raw && typeof raw === 'object' ? migrate(raw) : null;
  return d && d.assignments.length + Object.keys(d.settings ?? {}).length > 0 ? d : null;
};
type Pulled = { rev: number; data?: unknown };

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), PUSH_DELAY);
}
function markDirty() {
  if (!session || !syncConfigured()) return;
  changeSeq++;
  session.dirty = true;
  saveSession();
  schedulePush();
}

/** Run one sync pass now (upload if there are local edits, else check for newer data). */
export function syncNow(): Promise<void> {
  return serial(() => pass(false));
}

/**
 * Full check against the account, ignoring the version this tab thinks it has. Used on
 * startup, for "Sync now", and when something swapped this device's data from elsewhere
 * (e.g. the Google account loading in) — so a stale copy can never sit here looking current.
 */
export function resync(): Promise<void> {
  if (session) session.rev = -1; // until the check finishes, any upload is refused and merged
  return serial(() => pass(true));
}

async function pass(full: boolean) {
  if (paused()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return update({ status: 'offline' });
  update({ status: 'syncing' });
  try {
    if (session!.dirty && !full) await push();
    else await pull(full ? -1 : session!.rev);
    if (session && !snap.conflict) update({ status: 'synced', lastSynced: Date.now(), error: '' });
  } catch (e) {
    handleError(e);
  }
}

async function pull(since: number) {
  const r = await rpc<Pulled>('sync_pull', { p_token: session!.token, p_since: since });
  if (r.data === undefined) {
    // Nothing newer on the server. If we have edits, they still need to go up.
    if (session!.dirty) await push();
    return;
  }
  await reconcile(r.rev, asData(r.data));
}

/** Bring this device and the server version `rev` into agreement (merge if they differ). */
async function reconcile(rev: number, remote: PersistedState | null, depth = 0) {
  const s = session!;
  // Samples never go into (or stay in) an account — drop them here and everywhere.
  const current = actions.snapshot();
  const local = scrubSamples(current);
  if (local !== current) {
    actions.applyRemote(local);
    markSamplesDone();
  }
  s.rev = rev;
  if (!remote) {
    s.dirty = local.assignments.length > 0; // empty account → upload what's here
  } else {
    const merged = merge(local, scrubSamples(remote));
    if (!sameContent(merged, local)) actions.applyRemote(merged);
    s.dirty = !sameContent(merged, remote); // vs the account as stored, so a cleanup goes up too
  }
  saveSession();
  if (s.dirty) await push(depth);
}

async function push(depth = 0) {
  const s = session!;
  const seq = changeSeq;
  const r = await rpc<{ ok: boolean; rev: number }>('sync_push', { p_token: s.token, p_data: actions.snapshot(), p_base: s.rev });
  if (r.ok) {
    s.rev = r.rev;
    if (seq === changeSeq) s.dirty = false; // edits made mid-upload go up next time
    saveSession();
    if (s.dirty) schedulePush();
    return;
  }
  // Someone saved first: fetch their version, merge, and try again on top of it.
  if (depth >= 3) throw new Error('Another device keeps saving at the same moment — will retry shortly.');
  const p = await rpc<Pulled>('sync_pull', { p_token: s.token, p_since: -1 });
  await reconcile(p.rev, asData(p.data), depth + 1);
}

function handleError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  if (/SIGNED_OUT/.test(msg)) {
    session = null;
    saveSession();
    update({ status: 'off', error: '', conflict: null });
    actions.toast('Auto-sync was signed out on this device — sign in again in Settings.', undefined, 6000);
  } else if (e instanceof TypeError) {
    update({ status: 'offline' }); // fetch failed: no connection
  } else {
    update({ status: 'error', error: msg });
  }
}

/**
 * Sign in (or create the account) on this device and line the data up:
 * account empty → upload this device; device has no data of its own → take the
 * account's; both have their own (and they really differ) → ask.
 */
export async function signIn(user: string, pass: string, create: boolean): Promise<void> {
  const r = await rpc<{ token: string; username: string }>('sync_signin', { p_user: user, p_pass: pass, p_create: create });
  const p = await rpc<Pulled>('sync_pull', { p_token: r.token, p_since: -1 });
  const remote = asData(p.data);
  const local = actions.snapshot();
  session = { user: r.username, token: r.token, rev: p.rev, dirty: false };
  setSyncUser(r.username);
  saveSession();
  update({ status: 'syncing', error: '', conflict: null });

  let target: PersistedState | null = remote;
  if (!remote || real(remote).length === 0) {
    target = null; // account has nothing of its own yet → this device's data goes up
  } else if (real(local).length === 0) {
    actions.applyRemote(remote); // fresh device (or just samples) → take the account's
  } else {
    const merged = merge(local, remote);
    if (!sameContent(merged, remote) && !sameContent(merged, local)) {
      return update({ status: 'conflict', conflict: { rev: p.rev, data: remote, localCount: real(local).length, remoteCount: real(remote).length } });
    }
  }
  await serial(async () => {
    try {
      await reconcile(p.rev, target);
      update({ status: 'synced', lastSynced: Date.now(), error: '' });
    } catch (e) {
      handleError(e);
    }
  });
}

/** Answer the first-sign-in question: combine both, keep the account's, or keep this device's. */
export async function resolveConflict(keep: 'merge' | 'remote' | 'local'): Promise<void> {
  const c = snap.conflict;
  if (!c || !session) return;
  const local = actions.snapshot();
  const now = Date.now();
  if (keep === 'remote') {
    actions.applyRemote(c.data);
  } else if (keep === 'merge') {
    actions.applyRemote({ ...local, assignments: real(local) }); // samples don't go into the account
  } else {
    // This device's copy wins everywhere: newer stamps, and delete what only the account had.
    const mine = new Set(local.assignments.map((a) => a.id));
    actions.applyRemote({
      ...local,
      assignments: local.assignments.map((a) => ({ ...a, updatedAt: now })),
      settingsAt: now,
      deleted: [...(local.deleted ?? []), ...c.data.assignments.filter((a) => !mine.has(a.id)).map((a) => ({ id: a.id, at: now }))],
    });
  }
  update({ conflict: null, status: 'syncing' });
  await serial(async () => {
    try {
      await reconcile(c.rev, c.data);
      update({ status: 'synced', lastSynced: Date.now(), error: '' });
    } catch (e) {
      handleError(e);
    }
  });
}

/** Stop syncing on this device. Local data stays as it is. */
export async function signOut(): Promise<void> {
  const s = session;
  session = null;
  saveSession();
  clearTimeout(pushTimer);
  update({ status: 'off', error: '', conflict: null, lastSynced: null });
  if (s) await rpc('sync_signout', { p_token: s.token }).catch(() => {});
}

/**
 * Another tab signed in or out: follow it (tabs share the sign-in, not the sync progress).
 *  - same account, new key (signed out and back in) → adopt the key, full check;
 *  - signed in to a different account, or while this tab was signed out → reload,
 *    so this tab shows the data that tab lined up instead of merging its own copy in;
 *  - signed out → stop syncing here too (data stays).
 */
function onStorage(e: StorageEvent) {
  if (e.key !== KEY) return;
  const next = loadSession();
  if (next?.token === session?.token) return; // just another tab's progress — ignore
  if (next && next.user !== session?.user) {
    session = null;
    update({ status: 'syncing', conflict: null, error: '' });
    setTimeout(() => location.reload(), 1500); // give that tab time to save its lined-up data
    return;
  }
  session = next;
  update({ status: session ? 'syncing' : 'off', conflict: null, error: '' });
  if (session) void resync();
}

let started = false;
/** Wire auto-sync into the app (call once). */
export function startAutoSync() {
  if (started) return;
  started = true;
  try {
    localStorage.removeItem('eisen.syncbase'); // left over from the first auto-sync version
  } catch {
    /* ignore */
  }
  onLocalChange(markDirty);
  window.addEventListener('storage', onStorage);
  const kick = () => {
    if (document.visibilityState === 'visible') void syncNow();
  };
  setInterval(kick, POLL_EVERY);
  window.addEventListener('focus', kick);
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    // Leaving the tab: upload pending edits right away. Coming back: check for new ones.
    if (document.visibilityState === 'hidden') {
      if (session?.dirty) void syncNow();
    } else kick();
  });
  void resync(); // full check on startup
}
