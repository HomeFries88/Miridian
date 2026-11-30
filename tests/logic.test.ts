// Run with: npx tsx tests/logic.test.ts   (or adapt to Vitest)
import assert from 'node:assert/strict';
import { score } from '../src/lib/scoring';
import { generatePlan } from '../src/lib/scheduler';
import { addDays, daysBetween } from '../src/lib/dates';
import { DEFAULT_SETTINGS, type Assignment, type AssignmentType, type PersistedState } from '../src/types';
import { eq, merge, sameContent, scrubSamples } from '../src/lib/merge';

const today = '2026-11-25';
const mk = (id: string, type: AssignmentType, est: number, d: number): Assignment => ({
  id, title: id, type, estimatedMinutes: est, minutesLogged: 0, completed: false,
  dueDate: addDays(today, d), createdAt: today,
});

const r1 = (n: number) => Math.round(n * 10) / 10;
const cases: [Assignment, number, number, number, string][] = [
  [mk('bio', 'exam', 240, -1), 9.6, 10.0, 9.8, 'do'],
  [mk('chem', 'exam', 180, 3), 9.2, 5.1, 7.2, 'plan'],
  [mk('essay', 'project', 360, 4), 9.0, 5.1, 7.1, 'plan'],
  [mk('spanish', 'daily', 20, 0), 2.1, 10.0, 6.1, 'quick'],
  [mk('calc', 'quiz', 30, 1), 4.2, 7.6, 5.9, 'quick'],
  [mk('fair', 'project', 600, 12), 9.0, 0.6, 4.8, 'plan'],
];
for (const [a, I, U, P, q] of cases) {
  const s = score(a, today, 180);
  assert.deepEqual([r1(s.I), r1(s.U), r1(s.P), s.quadrant], [I, U, P, q], a.id);
}
console.log('scoring: worked examples match');

// DST / timezone sanity
assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
assert.equal(daysBetween('2026-11-25', '2026-12-01'), 6);

const plan = generatePlan([cases[1][0], cases[2][0], cases[3][0]], DEFAULT_SETTINGS, today);
const rows = plan.blocks.map((b) => `${b.start}-${b.end} ${b.kind} ${b.segments.map((s) => `${s.assignmentId}:${s.minutes}`).join(',')}`);
console.log(rows.join('\n'));
assert.deepEqual(rows, [
  '16:00-16:45 study chem:45',
  '16:45-16:55 break ',
  '16:55-17:40 study chem:15,essay:30',
  '17:40-17:50 break ',
  '17:50-18:35 study essay:45',
  '18:35-18:45 break ',
  '18:45-19:20 study essay:15,spanish:20',
]);
assert.equal(plan.overloadMinutes, 0);

const plan2 = generatePlan([cases[0][0], cases[1][0], cases[2][0], cases[3][0]], DEFAULT_SETTINGS, today);
assert.equal(plan2.overloadMinutes, 230);
console.log('scheduler: example plan and overload (230) match');

// ── Auto-sync merge: newest change wins, per item ─────────────────────────────
{
  const T = (n: number) => 1_800_000_000_000 + n * 1000; // fixed timestamps
  const at = (a: Assignment, t: number): Assignment => ({ ...a, updatedAt: T(t) });
  const A = at(mk('a', 'quiz', 30, 1), 1);
  const B = at(mk('b', 'exam', 120, 3), 1);
  const C = at(mk('c', 'daily', 20, 0), 1);
  const st = (assignments: Assignment[], extra: Partial<PersistedState> = {}): PersistedState => ({ schemaVersion: 1, assignments, settings: DEFAULT_SETTINGS, ...extra });
  const ids = (d: PersistedState) => d.assignments.map((x) => x.id).sort().join(',');
  const get = (d: PersistedState, id: string) => d.assignments.find((x) => x.id === id);
  const NOW = T(100);

  // Key order doesn't matter (Postgres jsonb reorders keys).
  assert.ok(eq({ x: 1, y: { p: 1, q: 2 } }, { y: { q: 2, p: 1 }, x: 1 }));

  // Each side adds something different → both kept.
  const D = at(mk('d', 'task', 0, 2), 5), E = at(mk('e', 'task', 0, 2), 6);
  assert.equal(ids(merge(st([A, B, C, D]), st([A, B, C, E]), NOW)), 'a,b,c,d,e');

  // THE BUG SEEN IN THE BROWSER: a tab holding an older copy (missing a newer item,
  // no deletion recorded) must not delete it — the newer item survives.
  const added = at(mk('new', 'task', 0, 1), 9);
  assert.equal(ids(merge(st([A, B]), st([A, B, added]), NOW)), 'a,b,new');
  assert.equal(ids(merge(st([A, B, added]), st([A, B]), NOW)), 'a,b,new');

  // A real deletion (tombstone newer than the item's last edit) wins, from either side.
  assert.equal(ids(merge(st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), st([A, B, C]), NOW)), 'a,c');
  assert.equal(ids(merge(st([A, B, C]), st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), NOW)), 'a,c');
  // …but an edit made after the deletion brings it back, and the marker is dropped.
  const Blate = at({ ...B, title: 'edited later' }, 4);
  const revived = merge(st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), st([A, Blate, C]), NOW);
  assert.equal(get(revived, 'b')?.title, 'edited later');
  assert.equal((revived.deleted ?? []).length, 0);

  // Newer edit wins regardless of side.
  const Bdone = at({ ...B, completed: true }, 2);
  assert.equal(get(merge(st([A, B, C]), st([A, Bdone, C]), NOW), 'b')?.completed, true);
  assert.equal(get(merge(st([A, Bdone, C]), st([A, B, C]), NOW), 'b')?.completed, true);

  // Same timestamp, different content → same winner on both devices (no ping-pong).
  const C1 = at({ ...C, title: 'one' }, 7), C2 = at({ ...C, title: 'two' }, 7);
  assert.equal(get(merge(st([C1]), st([C2]), NOW), 'c')?.title, get(merge(st([C2]), st([C1]), NOW), 'c')?.title);

  // Settings: whoever changed them last.
  const m = merge(st([A], { settings: { ...DEFAULT_SETTINGS, theme: 'sakura' }, settingsAt: T(5) }), st([A], { settings: { ...DEFAULT_SETTINGS, theme: 'lagoon' }, settingsAt: T(8) }), NOW);
  assert.equal(m.settings.theme, 'lagoon');

  // Order-independent and stable: merging either way gives the same data, and re-merging changes nothing.
  const left = st([A, Bdone, D], { deleted: [{ id: 'c', at: T(4) }] });
  const right = st([A, B, C, E], { settings: { ...DEFAULT_SETTINGS, blockMinutes: 30 }, settingsAt: T(3) });
  const lr = merge(left, right, NOW), rl = merge(right, left, NOW);
  assert.ok(sameContent(lr, rl));
  assert.ok(sameContent(merge(lr, right, NOW), lr));
  assert.ok(sameContent(merge(lr, lr, NOW), lr));

  // Old data without timestamps still merges (identical copies stay identical).
  const plainA = mk('a', 'quiz', 30, 1);
  assert.ok(sameContent(merge(st([plainA]), st([plainA]), NOW), st([plainA])));
  console.log('auto-sync: merge keeps the newest change per item and never drops newer items');

  // Samples: scrubbed out with deletion markers, so they vanish on other devices too.
  const S1 = mk('sample-1', 'quiz', 30, 1), S2 = at(mk('sample-2', 'exam', 60, 2), 3);
  const polluted = st([A, S1, S2]);
  const clean = scrubSamples(polluted, NOW);
  assert.equal(ids(clean), 'a');
  assert.deepEqual((clean.deleted ?? []).map((t) => t.id).sort(), ['sample-1', 'sample-2']);
  assert.equal(scrubSamples(clean, NOW), clean); // nothing to do → same object
  // Another device still holding the samples: merging with the cleaned copy removes them.
  assert.equal(ids(merge(st([A, S1, S2]), clean, NOW)), 'a');
  // And the cleaned result is stable (no back-and-forth).
  const settled = merge(clean, st([A, S1, S2]), NOW);
  assert.ok(sameContent(merge(settled, clean, NOW), settled));
  console.log('auto-sync: sample assignments are removed everywhere and stay removed');
}
