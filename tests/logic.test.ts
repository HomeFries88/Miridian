// Run with: npx tsx tests/logic.test.ts   (or adapt to Vitest)
import assert from 'node:assert/strict';
import { score } from '../src/lib/scoring';
import { generatePlan } from '../src/lib/scheduler';
import { addDays, daysBetween } from '../src/lib/dates';
import { DEFAULT_SETTINGS, type Assignment, type AssignmentType } from '../src/types';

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
