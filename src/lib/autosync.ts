/**
 * Automatic sync across devices for the username + password account.
 *
 * Sign in once per device → the server hands back a random device key (the
 * password is never stored). After that:
 *  - every real local edit is uploaded ~2 s later (debounced);
 *  - other devices' changes are pulled every 20 s while the app is visible, and
 *    immediately when you come back to the tab or reconnect.
 * Every upload says which version it was based on; the server refuses it if
 * someone else saved first, so a device that's behind can never silently
 * overwrite newer data. When both sides changed, they're merged item by item
 * against the last synced copy (the "base"), so nobody has to choose. Only the
 * very first sign-in with data on both sides asks the user.
 *
 * Paused while signed in with Google (that account syncs on its own).
 */
import { useSyncExternalStore } from 'react';
import { actions, getState, onLocalChange } from '../store';
import { migrate } from './platform';
import { rpc, setSyncUser, syncConfigured } from './sync';
import { eq, merge3, type Base } from './merge';
import type { Assignment, PersistedState, Settings } from '../types';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error' | 'conflict';

interface Session {
  user: string;
  token: string;
  rev: number; // the server version this device's data is based on
  dirty: boolean; // local edits not yet uploaded
}

/** Two copies disagree and the user has to pick one. */
export interface Conflict {
  reason: 'signin' | 'both';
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
const BASE_KEY = 'eisen.syncbase'; // the last copy this device and the server agreed on
const PUSH_DELAY = 2000;
const POLL_EVERY = 20_000;

function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && typeof s.token === 'string' && typeof s.user === 'string' ? { rev: -1, dirty: false, ...s } : null;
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

function loadBase(): Base | null {
  try {
    return JSON.parse(localStorage.getItem(BASE_KEY) || 'null');
  } catch {
    return null;
  }
}
let base: Base | null = loadBase();
function setBase(d: { assignments: Assignment[]; settings: Partial<Settings> } | null) {
  base = d ? { assignments: d.assignments, settings: d.settings } : null;
  try {
    if (base) localStorage.setItem(BASE_KEY, JSON.stringify(base));
    else localStorage.removeItem(BASE_KEY);
  } catch {
    /* storage blocked — merging falls back to asking */
  }
}

let session: Session | null = loadSession();
let snap: SyncSnapshot = { status: session ? 'synced' : 'off', user: session?.user ?? null, lastSynced: null, error: '', conflict: null };
const listeners = new Set<() => void>();
function update(patch: Partial<SyncSnapshot>) {
  snap = { ...snap, ...patch, user: session?.user ?? null };
  listeners.forEach((l) => l());
}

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
const paused = () => !session || !syncConfigured() || getState().user != null;

const realAssignments = (d: { assignments: Assignment[] }) => d.assignments.filter((a) => !a.id.startsWith('sample-'));
/** Same assignments + settings? (Plans are rebuilt per device, so they're not compared.) */
const sameContent = (a: PersistedState, b: PersistedState) => eq(a.assignments, b.assignments) && eq(a.settings, b.settings);

const asData = (raw: unknown): PersistedState | null => {
  const d = raw && typeof raw === 'object' ? migrate(raw) : null;
  return d && d.assignments.length + Object.keys(d.settings ?? {}).length > 0 ? d : null;
};

function markDirty() {
  if (paused()) return;
  changeSeq++;
  session!.dirty = true;
  saveSession();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), PUSH_DELAY);
}

/** Run one sync pass now (upload if there are local edits, else check for remote ones). */
export function syncNow(): Promise<void> {
  return serial(cycle);
}

async function cycle() {
  if (paused() || snap.conflict) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return update({ status: 'offline' });
  update({ status: 'syncing' });
  try {
    if (session!.dirty) await push();
    else await pull();
    if (!snap.conflict && session) update({ status: 'synced', lastSynced: Date.now(), error: '' });
  } catch (e) {
    handleError(e);
  }
}

async function pull() {
  const s = session!;
  const r = await rpc<{ rev: number; data?: unknown }>('sync_pull', { p_token: s.token, p_since: s.rev });
  if (r.data === undefined || r.rev <= s.rev) return;
  const remote = asData(r.data);
  if (s.dirty && remote && !sameContent(remote, actions.snapshot())) {
    return mergeIn(r.rev, remote);
  }
  if (remote) actions.applyRemote(remote);
  setBase(remote);
  s.rev = r.rev;
  s.dirty = false;
  saveSession();
}

/** Both sides changed: merge theirs into ours, then upload the result on top of their version. */
async function mergeIn(rev: number, remote: PersistedState) {
  if (!base) return setConflict('both', rev, remote); // nothing to merge against (shouldn't happen)
  const merged = merge3(base, actions.snapshot(), remote);
  actions.applyRemote(merged);
  setBase(remote);
  session!.rev = rev;
  session!.dirty = !sameContent(merged, remote);
  saveSession();
  actions.toast('Merged in changes from your other device.');
  if (session!.dirty) await push();
}

async function push() {
  const s = session!;
  const seq = changeSeq;
  const sent = actions.snapshot();
  const r = await rpc<{ ok: boolean; rev: number }>('sync_push', { p_token: s.token, p_data: sent, p_base: s.rev });
  if (r.ok) {
    s.rev = r.rev;
    setBase(sent);
    if (seq === changeSeq) s.dirty = false; // edits made mid-upload go up next time
    saveSession();
    if (s.dirty) markDirtyAgain();
    return;
  }
  // Another device saved first. Identical → just catch up; different → merge.
  const p = await rpc<{ rev: number; data?: unknown }>('sync_pull', { p_token: s.token, p_since: s.rev });
  const remote = asData(p.data);
  if (!remote || sameContent(remote, actions.snapshot())) {
    s.rev = p.rev;
    if (remote) setBase(remote);
    saveSession();
    return push(); // retry on top of the current version
  }
  await mergeIn(p.rev, remote);
}
function markDirtyAgain() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), PUSH_DELAY);
}

function setConflict(reason: Conflict['reason'], rev: number, data: PersistedState) {
  update({
    status: 'conflict',
    conflict: { reason, rev, data, localCount: realAssignments(actions.snapshot()).length, remoteCount: realAssignments(data).length },
  });
}

/** Resolve a conflict: combine both, keep the account's copy, or keep this device's. */
export function resolveConflict(keep: 'merge' | 'remote' | 'local'): Promise<void> {
  const c = snap.conflict;
  if (!c || !session) return Promise.resolve();
  if (keep === 'remote') {
    actions.applyRemote(c.data);
    session.dirty = false;
  } else if (keep === 'merge') {
    // No shared history yet, so this is a plain union (samples dropped).
    const local = actions.snapshot();
    const merged = merge3({ assignments: [], settings: c.data.settings }, { ...local, assignments: realAssignments(local) }, c.data);
    actions.applyRemote(merged);
    session.dirty = !sameContent(merged, c.data);
  } else {
    session.dirty = true;
  }
  setBase(c.data);
  session.rev = c.rev;
  saveSession();
  update({ conflict: null });
  return syncNow();
}

function handleError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  if (/SIGNED_OUT/.test(msg)) {
    session = null;
    saveSession();
    setBase(null);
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
 * empty account → upload this device; empty device → take the account's;
 * both have data → ask which to keep.
 */
export async function signIn(user: string, pass: string, create: boolean): Promise<void> {
  const r = await rpc<{ token: string; username: string }>('sync_signin', { p_user: user, p_pass: pass, p_create: create });
  const s: Session = { user: r.username, token: r.token, rev: -1, dirty: false };
  const p = await rpc<{ rev: number; data?: unknown }>('sync_pull', { p_token: s.token, p_since: -1 });
  const remote = asData(p.data);
  const local = actions.snapshot();
  session = s;
  setSyncUser(r.username);
  s.rev = p.rev;
  if (!remote || realAssignments(remote).length === 0) {
    s.dirty = true; // account is empty → this device's data goes up
  } else if (realAssignments(local).length === 0 || sameContent(remote, local)) {
    actions.applyRemote(remote);
    setBase(remote);
  } else {
    saveSession();
    return setConflict('signin', p.rev, remote);
  }
  saveSession();
  update({ status: 'synced', error: '', conflict: null });
  await syncNow();
}

/** Stop syncing on this device. Local data stays as it is. */
export async function signOut(): Promise<void> {
  const s = session;
  session = null;
  saveSession();
  setBase(null);
  clearTimeout(pushTimer);
  update({ status: 'off', error: '', conflict: null, lastSynced: null });
  if (s) await rpc('sync_signout', { p_token: s.token }).catch(() => {});
}

let started = false;
/** Wire auto-sync into the app (call once). */
export function startAutoSync() {
  if (started) return;
  started = true;
  onLocalChange(markDirty);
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
  void syncNow();
}
