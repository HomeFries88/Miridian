/**
 * Pure helpers for auto-sync: order-insensitive comparison and the merge.
 * Kept free of browser/store imports so they can be unit-tested in Node.
 *
 * Merge rule ("newest wins", per item): every assignment carries `updatedAt`
 * (stamped by the store on each change) and deletions leave a tombstone. For each
 * assignment the newer version wins; a tombstone newer than the last edit deletes
 * it. Settings go to whichever side changed them last. The result doesn't depend
 * on which device does the merging (ties are broken deterministically), so two
 * devices can never bounce changes back and forth.
 */
import type { Assignment, PersistedState, Tombstone } from '../types';
import { mergeProgress } from './milestones';
import { mergeVisits } from './streak';
import { mergeSeasons } from './seasons';
import { toISODate } from './dates';

/** JSON with sorted keys — the server (Postgres jsonb) reorders object keys, so plain JSON.stringify can't compare. */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x,
  );
export const eq = (a: unknown, b: unknown) => stable(a) === stable(b);

const TOMBSTONE_DAYS = 90;
const byId = (t: Tombstone[] | undefined) => [...(t ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.at - b.at));

/** Same data for sync purposes? (Plans are rebuilt per device, so they're not compared.) */
export function sameContent(a: PersistedState, b: PersistedState): boolean {
  return (
    eq(a.assignments, b.assignments) && eq(a.settings, b.settings) && eq(byId(a.deleted), byId(b.deleted)) && (a.settingsAt ?? 0) === (b.settingsAt ?? 0)
  );
}

/**
 * Sample assignments are a one-time demo and never belong in an account. Remove them,
 * leaving deletion markers so any copies that already reached other devices go too.
 */
export function scrubSamples(d: PersistedState, now = Date.now()): PersistedState {
  const samples = d.assignments.filter((a) => a.id.startsWith('sample-'));
  if (!samples.length) return d;
  return {
    ...d,
    assignments: d.assignments.filter((a) => !a.id.startsWith('sample-')),
    deleted: [...(d.deleted ?? []).filter((t) => !samples.some((s) => s.id === t.id)), ...samples.map((s) => ({ id: s.id, at: now }))],
  };
}

/** Pick the newer of two versions; exact ties go to the same side on every device. */
function newer<T>(x: T, xt: number, y: T, yt: number): T {
  if (xt !== yt) return xt > yt ? x : y;
  return stable(x) >= stable(y) ? x : y;
}

/** Merge two copies. `local.plan` is kept (each device builds its own plan). */
export function merge(local: PersistedState, remote: PersistedState, now = Date.now()): PersistedState {
  // Tombstones: latest deletion time per id.
  const dead = new Map<string, number>();
  for (const t of [...(local.deleted ?? []), ...(remote.deleted ?? [])]) dead.set(t.id, Math.max(dead.get(t.id) ?? 0, t.at));

  const L = new Map(local.assignments.map((a) => [a.id, a]));
  const R = new Map(remote.assignments.map((a) => [a.id, a]));
  const assignments: Assignment[] = [];
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const l = L.get(id);
    const r = R.get(id);
    const win = l && r ? newer(l, l.updatedAt ?? 0, r, r.updatedAt ?? 0) : (l ?? r)!;
    const diedAt = dead.get(id);
    if (diedAt !== undefined && diedAt >= (win.updatedAt ?? 0)) continue; // deleted after its last edit
    if (diedAt !== undefined) dead.delete(id); // edited after the deletion → it lives; drop the stale marker
    assignments.push(win);
  }
  // Stable order on every device: by creation time, then id.
  assignments.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const cutoff = now - TOMBSTONE_DAYS * 864e5;
  const live = new Set(assignments.map((a) => a.id));
  const deleted = byId([...dead].filter(([id, at]) => at > cutoff && !live.has(id)).map(([id, at]) => ({ id, at })));

  const lt = local.settingsAt ?? 0;
  const rt = remote.settingsAt ?? 0;
  const won = newer(local.settings, lt, remote.settings, rt);
  // (Progress toward the pets' new looks is kept from both: whatever either device counted.)
  const petProgress = mergeProgress(local.settings.petProgress, remote.settings.petProgress);
  const blots = [...new Set([...(local.settings.petBlots ?? []), ...(remote.settings.petBlots ?? [])])].sort();
  // (So is the daily streak: a day either device was in counts.)
  const visits = mergeVisits(local.settings.visits, remote.settings.visits, toISODate(new Date(now)));
  // (And the seasons: every coat either earned, and this season's days from both.)
  const seasons = mergeSeasons(local.settings, remote.settings, toISODate(new Date(now)));
  const settings = { ...won, ...(petProgress && { petProgress }), ...(blots.length && { petBlots: blots }), ...(visits && { visits }), ...seasons };

  return { schemaVersion: 1, assignments, settings, settingsAt: Math.max(lt, rt), deleted, plan: local.plan };
}
