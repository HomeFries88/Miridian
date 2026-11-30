// Run with: npx tsx tests/logic.test.ts   (or adapt to Vitest)
import assert from 'node:assert/strict';
import { score } from '../src/lib/scoring';
import { generatePlan } from '../src/lib/scheduler';
import { addDays, daysBetween } from '../src/lib/dates';
import { DEFAULT_SETTINGS, type Assignment, type AssignmentType, type PersistedState } from '../src/types';
import { eq, merge3 } from '../src/lib/merge';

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

// ── Auto-sync three-way merge ────────────────────────────────────────────────
{
  const A = mk('a', 'quiz', 30, 1);
  const B = mk('b', 'exam', 120, 3);
  const C = mk('c', 'daily', 20, 0);
  const st = (assignments: Assignment[], settings = DEFAULT_SETTINGS): PersistedState => ({ schemaVersion: 1, assignments, settings });
  const base = { assignments: [A, B, C], settings: DEFAULT_SETTINGS };
  const ids = (d: PersistedState) => d.assignments.map((x) => x.id).sort().join(',');

  // Key order doesn't matter (Postgres jsonb reorders keys).
  assert.ok(eq({ x: 1, y: { p: 1, q: 2 } }, { y: { q: 2, p: 1 }, x: 1 }));

  // Each side adds something different → both kept.
  const D = mk('d', 'task', 0, 2), E = mk('e', 'task', 0, 2);
  assert.equal(ids(merge3(base, st([A, B, C, D]), st([A, B, C, E]))), 'a,b,c,d,e');

  // Deleted on one side, untouched on the other → deleted.
  assert.equal(ids(merge3(base, st([A, C]), st([A, B, C]))), 'a,c');
  assert.equal(ids(merge3(base, st([A, B, C]), st([A, C]))), 'a,c');

  // Edited remotely only → remote version; edited locally only → local version.
  const Bdone = { ...B, completed: true };
  assert.equal(merge3(base, st([A, B, C]), st([A, Bdone, C])).assignments.find((x) => x.id === 'b')!.completed, true);
  const Cren = { ...C, title: 'renamed' };
  assert.equal(merge3(base, st([A, B, Cren]), st([A, B, C])).assignments.find((x) => x.id === 'c')!.title, 'renamed');

  // Edited on both → this device wins; edited here but deleted there → kept.
  const Cother = { ...C, title: 'other' };
  assert.equal(merge3(base, st([A, B, Cren]), st([A, B, Cother])).assignments.find((x) => x.id === 'c')!.title, 'renamed');
  assert.equal(ids(merge3(base, st([A, B, Cren]), st([A, B]))), 'a,b,c');

  // Settings merge per field.
  const m = merge3(base, st([A], { ...DEFAULT_SETTINGS, theme: 'sakura' }), st([A], { ...DEFAULT_SETTINGS, blockMinutes: 30 }));
  assert.equal(m.settings.theme, 'sakura');
  assert.equal(m.settings.blockMinutes, 30);
  console.log('auto-sync: three-way merge keeps both sides\' changes');
}
