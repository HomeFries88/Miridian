// ── Milestones: each creature's new look, earned by doing the thing that sets off its special move ──
//
// Only real, settled work counts, so it can't be had by ticking things on and off:
//  · once per assignment, ever (and never the sample ones, or events);
//  · it has to have been on your list, set up as it is, for a while before you finished it (AGED): adding something and
//    ticking it straight off doesn't count, and nor does turning something into an exam (say) just before you finish it;
//  · it has to still be done a little while later (SETTLE): undo it straight away and it never counted;
//  · only so many a day count toward any one look (CAP).
// What made it count (its quadrant, whether it was overdue…) is worked out for the moment you finished it.

import type { Assignment, AssignmentType, DailyPlan, PetProgress, Settings } from '../types';
import type { PetKind } from './petArt';
import { daysBetween, toISODate } from './dates';
import { linesOf, score } from './scoring';
import { segDone } from './scheduler';

/** How long before you finish something it has to have been on your list, as it is (ms). */
export const AGED = 3 * 3600e3;
/** How long it has to stay done to count (ms). */
export const SETTLE = 10 * 60e3;
/** At most this many a day toward any one look. */
export const CAP = 3;
/** Finished this many days early: the raiju's kind of work. */
const EARLY = 2;
/** The wendigo's kind of day: this much finished. */
const FEAST = 5;
/** A whole day's plan only counts if there was at least this much study in it (minutes). */
const REAL_PLAN = 45;
/** The kitsune's: points for each kind of work (as for its tails). */
const POINTS: Record<AssignmentType, number> = { task: 1, daily: 1, quiz: 2, project: 4, exam: 5, event: 0 };

export interface Milestone {
  /** What to do, and how many. */
  what: string;
  goal: number;
  /** What counts: one assignment at a time, a day at a time, or points. */
  by: 'task' | 'day' | 'points';
}
export const MILESTONES: Partial<Record<PetKind, Milestone>> = {
  dragon: { what: 'Finish 25 Do Now assignments', goal: 25, by: 'task' },
  cerberus: { what: 'Finish 10 exams', goal: 10, by: 'task' },
  phoenix: { what: 'Finish 10 overdue assignments', goal: 10, by: 'task' },
  raiju: { what: `Finish 20 assignments at least ${EARLY} days early`, goal: 20, by: 'task' },
  bunny: { what: 'Finish 30 Quick Wins', goal: 30, by: 'task' },
  redpanda: { what: 'Finish 5 projects', goal: 5, by: 'task' },
  baku: { what: 'Clear out your last overdue assignment 5 times', goal: 5, by: 'task' },
  unicorn: { what: `Finish your whole day’s plan on 15 days`, goal: 15, by: 'day' },
  xiuhcoatl: { what: 'Finish something on 14 different days', goal: 14, by: 'day' },
  wendigo: { what: `Finish ${FEAST} or more in a day, on 7 days`, goal: 7, by: 'day' },
  kitsune: { what: 'Earn 200 points of finished work (a task 1, a daily 1, a quiz 2, a project 4, an exam 5)', goal: 200, by: 'points' },
};

/** How far along it is toward its look. */
export const progressOf = (p: PetProgress | undefined, m: Milestone) => (p?.got ?? []).reduce((n, g) => n + (m.by === 'points' ? (g[2] ?? 0) : 1), 0);

const ms = (iso?: string) => (iso ? Date.parse(iso) : NaN);
/** When it was last set up as it is: its type, due date and importance. */
const shaped = (a: Assignment) => a.shapedAt ?? ms(a.createdAt);
/** Finished, for real: still done SETTLE later, and on your list as it is for AGED before that. */
export function counts(a: Assignment, now: number): boolean {
  const done = ms(a.completedAt);
  return a.completed && !a.id.startsWith('sample-') && a.type !== 'event' && done <= now - SETTLE && shaped(a) <= done - AGED;
}

interface Scene {
  assignments: Assignment[];
  settings: Settings;
  plan?: DailyPlan;
  today: string;
}

/** What was overdue at `when`: as things stood then. */
const lateAt = (x: Assignment, when: number, s: Settings) =>
  x.type !== 'event' && !x.id.startsWith('sample-') && ms(x.createdAt) < when && !(x.completed && ms(x.completedAt) <= when) && score(x, toISODate(new Date(when)), s.dailyStudyMinutes, when, linesOf(s)).overdue;

/** Does finishing `a` count toward this pet's look? */
function suits(pet: PetKind, a: Assignment, s: Scene): boolean {
  const when = ms(a.completedAt);
  const day = toISODate(new Date(when));
  const sc = () => score(a, day, s.settings.dailyStudyMinutes, when, linesOf(s.settings));
  switch (pet) {
    case 'dragon': return sc().quadrant === 'do';
    case 'cerberus': return a.type === 'exam';
    case 'phoenix': return sc().overdue;
    case 'raiju': return daysBetween(day, a.dueDate) >= EARLY;
    case 'bunny': return sc().quadrant === 'quick';
    case 'redpanda': return a.type === 'project';
    case 'baku': return sc().overdue && !s.assignments.some((x) => x.id !== a.id && lateAt(x, when, s.settings));
    case 'kitsune': return true;
    default: return false;
  }
}

/** Today's plan, all checked off, with real study in it? */
function planFinished(s: Scene): boolean {
  const p = s.plan;
  if (p?.date !== s.today) return false;
  const study = p.blocks.filter((b) => b.kind === 'study');
  const minutes = study.reduce((n, b) => n + b.segments.reduce((m, x) => m + x.minutes, 0), 0);
  return minutes >= REAL_PLAN && study.every((b) => b.segments.every((x) => segDone(b, x)));
}

export interface Settled {
  petProgress: Settings['petProgress'];
  petPlanDone: Settings['petPlanDone'];
  /** The ones that have just reached their goal. */
  reached: PetKind[];
}
/** Count whatever's newly settled. Null: nothing's changed. */
export function settle(s: Scene, now: number): Settled | null {
  const was = s.settings.petProgress ?? {};
  const progress: NonNullable<Settings['petProgress']> = {};
  let changed = false;
  const done = s.assignments.filter((a) => counts(a, now)).sort((a, b) => ms(a.completedAt) - ms(b.completedAt));
  const dayOf = (a: Assignment) => toISODate(new Date(ms(a.completedAt)));
  const add = (pet: PetKind, key: string, day: string, pts?: number) => {
    const p = (progress[pet] ??= { got: [...(was[pet]?.got ?? [])], ...(was[pet]?.at && { at: was[pet]!.at }) });
    if (p.got.some((g) => g[0] === key)) return;
    if (p.got.filter((g) => g[1] === day).length >= CAP) return; // (that's enough for one day)
    p.got.push(pts === undefined ? [key, day] : [key, day, pts]);
    changed = true;
  };
  for (const [pet, m] of Object.entries(MILESTONES) as [PetKind, Milestone][]) {
    const had = new Set((was[pet]?.got ?? []).map((g) => g[0]));
    if (m.by === 'task' || m.by === 'points') for (const a of done) if (!had.has(a.id) && suits(pet, a, s)) add(pet, a.id, dayOf(a), m.by === 'points' ? POINTS[a.type] : undefined);
  }
  // A day at a time.
  const days = new Map<string, number>();
  for (const a of done) days.set(dayOf(a), (days.get(dayOf(a)) ?? 0) + 1);
  for (const [day, n] of days) {
    add('xiuhcoatl', `day:${day}`, day);
    if (n >= FEAST) add('wendigo', `day:${day}`, day);
  }
  // The whole day's plan done: it counts once it's stayed done a while.
  let planDone = s.settings.petPlanDone;
  if (planFinished(s)) {
    if (planDone?.day !== s.today) (planDone = { day: s.today, at: now }), (changed = true);
    else if (now - planDone.at >= SETTLE) add('unicorn', `plan:${s.today}`, s.today);
  } else if (planDone?.day === s.today) (planDone = undefined), (changed = true);

  const reached: PetKind[] = [];
  for (const [pet, m] of Object.entries(MILESTONES) as [PetKind, Milestone][]) {
    const p = progress[pet];
    if (p && !p.at && progressOf(p, m) >= m.goal) (p.at = s.today), reached.push(pet);
  }
  if (!changed) return null;
  return { petProgress: { ...was, ...progress }, petPlanDone: planDone, reached };
}

/** Two devices' progress together: everything either has counted (once each), reached on whichever reached it first. */
export function mergeProgress(a: Settings['petProgress'], b: Settings['petProgress']): Settings['petProgress'] {
  if (!a || !b) return a ?? b;
  const out: NonNullable<Settings['petProgress']> = {};
  for (const pet of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<PetKind>) {
    const [x, y] = [a[pet], b[pet]];
    if (!x || !y) {
      out[pet] = (x ?? y)!;
      continue;
    }
    const got = [...x.got];
    for (const g of y.got) if (!got.some((h) => h[0] === g[0])) got.push(g);
    got.sort((p, q) => (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0));
    const at = [x.at, y.at].filter(Boolean).sort()[0];
    out[pet] = at ? { got, at } : { got };
  }
  return out;
}
