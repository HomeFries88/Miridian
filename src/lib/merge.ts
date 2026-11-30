/**
 * Pure helpers for auto-sync: order-insensitive comparison and a three-way merge.
 * Kept free of browser/store imports so they can be unit-tested in Node.
 */
import type { Assignment, PersistedState, Settings } from '../types';

/** The last copy a device and the server agreed on. */
export type Base = { assignments: Assignment[]; settings: Partial<Settings> };

/** JSON with sorted keys — the server (Postgres jsonb) reorders object keys, so plain JSON.stringify can't compare. */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x,
  );
export const eq = (a: unknown, b: unknown) => stable(a) === stable(b);
/**
 * Three-way merge against the last synced copy: whatever each side changed since
 * then is kept. An item edited on both sides keeps this device's version; an item
 * deleted on one side and untouched on the other is deleted.
 */
export function merge3(b: Base, local: PersistedState, remote: PersistedState): PersistedState {
  const B = new Map(b.assignments.map((a) => [a.id, a]));
  const L = new Map(local.assignments.map((a) => [a.id, a]));
  const R = new Map(remote.assignments.map((a) => [a.id, a]));
  const ids = [...new Set([...local.assignments.map((a) => a.id), ...remote.assignments.map((a) => a.id)])];
  const assignments: Assignment[] = [];
  for (const id of ids) {
    const was = B.get(id);
    const l = L.get(id);
    const r = R.get(id);
    if (l && r) assignments.push(eq(l, was) ? r : l); // remote-only change → theirs; otherwise ours
    else if (l) {
      if (!(was && eq(l, was))) assignments.push(l); // new here (or edited here) → keep; untouched + deleted there → drop
    } else if (r) {
      if (!(was && eq(r, was))) assignments.push(r);
    }
  }
  const settings = { ...remote.settings } as Settings;
  for (const k of Object.keys(local.settings) as (keyof Settings)[]) {
    if (!eq(local.settings[k], b.settings[k])) (settings as unknown as Record<string, unknown>)[k] = local.settings[k];
  }
  return { schemaVersion: 1, assignments, settings, plan: local.plan };
}
