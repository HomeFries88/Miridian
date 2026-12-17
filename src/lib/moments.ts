/**
 * Pet moments: each pet has one thing you can do in Miridian that belongs to it, and shows off its
 * special move when you do it (the moves themselves are in petActs). The store says what just
 * happened; this works out whose moment it is.
 */
import type { Assignment, AssignmentType, DailyPlan, Settings } from '../types';
import type { PetKind } from './petArt';
import { daysBetween, hhmmToMin, toISODate } from './dates';
import { segDone } from './scheduler';
import { linesOf, score } from './scoring';

/** Whose moment it is, and how many things it's about (when that matters). */
export interface Moment {
  pet: PetKind;
  n?: number;
}
/** Rarest first. The first group with a pet that's out gets the stage; within a group they take turns. */
export type Stars = Moment[][];

/** (With the assignments it's about, when there are any.) */
type Listener = (stars: Stars, ids: string[]) => void;
const subs = new Set<Listener>();
export const onMoment = (fn: Listener) => {
  subs.add(fn);
  return () => void subs.delete(fn);
};
export const emitMoment = (stars: Stars, ids: string[] = []) => {
  if (stars.length) subs.forEach((fn) => fn(stars, ids));
};

interface Snapshot {
  assignments: Assignment[];
  plan?: DailyPlan;
  today: string;
  settings: Pick<Settings, 'dailyStudyMinutes' | 'matrixUrgentDays' | 'matrixImportantAt'>;
}

/** Parts of today's plan not checked off yet. */
const openParts = (s: Snapshot) =>
  s.plan?.date === s.today ? s.plan.blocks.filter((b) => b.kind === 'study').reduce((n, b) => n + b.segments.filter((x) => !segDone(b, x)).length, 0) : 0;
/** Was that the last thing planned for today? */
const planDone = (before: Snapshot, after: Snapshot) => openParts(before) > 0 && openParts(after) === 0;

/** Finished this many days before it's due is lightning fast: the raiju's moment. */
const EARLY = 2;

/** An assignment was just checked off. */
export function finishStars(before: Snapshot, after: Snapshot, id: string, nowMs: number): Stars {
  const a = before.assignments.find((x) => x.id === id);
  if (!a || a.completed || a.type === 'event') return [];
  const s = score(a, before.today, before.settings.dailyStudyMinutes, nowMs, linesOf(before.settings));
  const stars: Stars = [];
  if (planDone(before, after)) stars.push([{ pet: 'unicorn' }]);
  if (a.type === 'exam') stars.push([{ pet: 'cerberus' }]);
  // The last of the overdue ones? That's the baku's. (Any other: the phoenix's.)
  const late = (x: Assignment) => !x.completed && x.type !== 'event' && score(x, before.today, before.settings.dailyStudyMinutes, nowMs).overdue;
  if (s.overdue && !before.assignments.some((x) => x.id !== id && late(x))) stars.push([{ pet: 'baku' }]);
  if (s.overdue) stars.push([{ pet: 'phoenix' }]);
  if (a.type === 'project') stars.push([{ pet: 'redpanda' }]);
  // The first one today lights the xiuhcoatl's new sun.
  if (!before.assignments.some((x) => x.completed && x.type !== 'event' && x.completedAt && toISODate(new Date(x.completedAt)) === before.today)) stars.push([{ pet: 'xiuhcoatl' }]);
  if (s.quadrant === 'do') stars.push([{ pet: 'dragon' }, { pet: 'wendigo' }]);
  const common: Moment[] = [];
  const early = daysBetween(before.today, a.dueDate);
  if (early >= EARLY) common.push({ pet: 'raiju', n: early });
  if (s.quadrant === 'quick') common.push({ pet: 'bunny' });
  if (a.type === 'daily' || a.type === 'task') common.push({ pet: 'dog' });
  common.push({ pet: 'wendigo' }); // (it isn't fussy: it'll eat anything)
  stars.push(common);
  return stars;
}

/** Something in a plan block was just checked off. */
export function blockStars(before: Snapshot, after: Snapshot, blockId: string): Stars {
  const was = before.plan?.blocks.find((b) => b.id === blockId);
  const is = after.plan?.blocks.find((b) => b.id === blockId);
  if (!was || !is || was.done || !is.done) return [];
  return [...(planDone(before, after) ? [[{ pet: 'unicorn' as const }]] : []), [{ pet: 'penguin' }]];
}

/** One of the tasks in a shared block was just checked off: the otter's moment (and how many are left in it). */
export function partStars(before: Snapshot, after: Snapshot, blockId: string): Stars {
  const block = after.plan?.blocks.find((b) => b.id === blockId);
  const was = before.plan?.blocks.find((b) => b.id === blockId);
  if (!block || !was || block.segments.length < 2) return [];
  const done = (b: typeof block) => b.segments.filter((x) => segDone(b, x)).length;
  return done(block) > done(was) ? [[{ pet: 'otter', n: block.segments.length - done(block) }]] : [];
}

/** You looked something up: the bat's moment. */
export const searchStars = (found: number): Stars => [[{ pet: 'bat', n: found }]];
/** You exported or printed something: the mimic's moment. `n`: how many pages it's good for. */
export const exportStars = (n: number): Stars => [[{ pet: 'mimic', n: Math.min(Math.max(Math.ceil(n / 8), 1), 5) }]];

/** You changed the theme: the bakunawa's moment. */
export const THEME_STARS: Stars = [[{ pet: 'bakunawa' }]];

/** How many study blocks are checked off today: the pebbles in the penguin's nest. */
export const pebbles = (s: Snapshot) => (s.plan?.date === s.today ? s.plan.blocks.filter((b) => b.kind === 'study' && b.segments.length > 0 && b.segments.every((x) => segDone(b, x))).length : 0);

/** The study block running right now (and not checked off yet): how much of it is left (1–0). */
export function studyLeft(s: Snapshot, secNow: number): { id: string; left: number } | null {
  if (s.plan?.date !== s.today) return null;
  for (const b of s.plan.blocks) {
    const from = hhmmToMin(b.start) * 60;
    const to = hhmmToMin(b.end) * 60;
    if (b.kind === 'study' && !b.done && from <= secNow && secNow < to) return { id: b.start, left: (to - secNow) / (to - from) };
  }
  return null;
}

/** What's still open and due today (or late), for the little bird's morning song. */
export const dueNow = (s: Snapshot) => {
  const open = s.assignments.filter((a) => !a.completed && a.type !== 'event');
  return { today: open.filter((a) => a.dueDate === s.today).length, late: open.filter((a) => a.dueDate < s.today).length };
};

// ── The kitsune's tails ──
export const FIRST_TAILS = 3;
/** Finished work earns points… */
const POINTS: Record<AssignmentType, number> = { task: 1, daily: 1, quiz: 2, project: 4, exam: 5, event: 0 };
/** …and at each of these totals it grows another tail, up to nine. */
export const TAIL_AT = [10, 25, 50, 90, 140, 200];
export const tailPoints = (assignments: Assignment[]) => assignments.reduce((n, a) => n + (a.completed && !a.id.startsWith('sample-') ? POINTS[a.type] : 0), 0);
export const tailsFor = (assignments: Assignment[]) => {
  const pts = tailPoints(assignments);
  return FIRST_TAILS + TAIL_AT.filter((x) => pts >= x).length;
};
/** Points still to go until the next tail (0 once it has all nine). */
export const toNextTail = (assignments: Assignment[], tails: number) => Math.max((TAIL_AT[tails - FIRST_TAILS] ?? 0) - tailPoints(assignments), 0);

// ── The wendigo's meals ──
/** How many of the assignments it ate that `day` it still has inside it (undo finishing one, and it has to give it back). */
export const mealsOn = (meals: Settings['petMeals'], assignments: Assignment[], day: string) =>
  meals?.day === day ? meals.ids.filter((id) => !assignments.some((a) => a.id === id && !a.completed)).length : 0;
/** How big that makes it (see buildOf in petArt): always bigger, but by a little less each time, or it would never fit on the screen. */
export const BIGGEST = 4;
export const sizeFor = (meals: number) => BIGGEST * (1 - 0.9 ** Math.max(meals, 0));
