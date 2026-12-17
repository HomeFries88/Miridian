// ── Milestones: each creature's new look, earned by doing the thing that sets off its special move ──
//
// Only real, settled work counts, so it can't be had by ticking things on and off:
//  · once per assignment, ever (and never the sample ones, or events);
//  · it has to have been on your list, set up as it is, for a while before you finished it (AGED): adding something and
//    ticking it straight off doesn't count, and nor does turning something into an exam (say) just before you finish it;
//  · it has to still be done a little while later (SETTLE): undo it straight away and it never counted;
//  · only so many a day count toward any one look (CAP).
// What made it count (its quadrant, whether it was overdue…) is worked out for the moment you finished it. On top of that:
//  · overdue only counts if it was on your list before it went late (not added with a due date already gone);
//  · early only counts if it was on your list for a day or more;
//  · exams and projects only count if you studied for them in your plan (STUDIED);
//  · the phoenix and the baku can also be earned by never being late (a clean record), a day at a time, once each day is
//    over; deleting or pushing back something overdue spoils that day.

import type { Assignment, AssignmentType, DailyPlan, PetProgress, Settings } from '../types';
import type { PetKind } from './petArt';
import { addDays, daysBetween, daysUntilDue, parseLocal, toISODate } from './dates';
import { linesOf, score } from './scoring';
import { segDone } from './scheduler';
import { streakOf } from './streak';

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
/** Exams and projects: at least this share of their time checked off in the plan… */
const STUDIED = 0.5;
/** …and at least this much (minutes). */
const STUDIED_MIN = 30;
/** The phoenix's clean record: this many days in a row (each with something finished) without anything going overdue. */
const STREAK = 21;
/** How far back the clean-record days are looked at (days). */
const LOOKBACK = 90;
const DAY = 86_400e3;
/** The dog's: a daily streak this long. */
const LOYAL = 30;
/** The kitsune's: points for each kind of work (as for its tails). */
const POINTS: Record<AssignmentType, number> = { task: 1, daily: 1, quiz: 2, project: 4, exam: 5, event: 0 };

export interface Milestone {
  /** What to do, and how many. */
  what: string;
  goal: number;
  /** What counts: one assignment at a time, a day at a time, or points. */
  by: 'task' | 'day' | 'points' | 'visits';
  /** Another way to earn it: by keeping a clean record. */
  or?: { what: string; goal: number; by: 'streak' | 'day' };
}
export const MILESTONES: Partial<Record<PetKind, Milestone>> = {
  dragon: { what: 'Finish 25 Do Now assignments', goal: 25, by: 'task' },
  dog: { what: `Come back to Miridian ${LOYAL} days in a row`, goal: LOYAL, by: 'visits' },
  cerberus: { what: 'Finish 10 exams you studied for in your plan', goal: 10, by: 'task' },
  phoenix: {
    what: 'Finish 10 overdue assignments',
    goal: 10,
    by: 'task',
    or: { what: `Go ${STREAK} days with something finished, without anything going overdue in between`, goal: STREAK, by: 'streak' },
  },
  raiju: { what: `Finish 20 assignments at least ${EARLY} days early`, goal: 20, by: 'task' },
  bunny: { what: 'Finish 30 Quick Wins', goal: 30, by: 'task' },
  redpanda: { what: 'Finish 5 projects you worked on in your plan', goal: 5, by: 'task' },
  baku: {
    what: 'Clear out your last overdue assignment 5 times',
    goal: 5,
    by: 'task',
    or: { what: 'End 10 days with nothing overdue and something finished', goal: 10, by: 'day' },
  },
  unicorn: { what: `Finish your whole day’s plan on 15 days`, goal: 15, by: 'day' },
  xiuhcoatl: { what: 'Finish something on 14 different days', goal: 14, by: 'day' },
  wendigo: { what: `Finish ${FEAST} or more in a day, on 7 days`, goal: 7, by: 'day' },
  kitsune: { what: 'Earn 200 points of finished work (a task 1, a daily 1, a quiz 2, a project 4, an exam 5)', goal: 200, by: 'points' },
};

/** How far along it is toward its look (for the daily streak: today's streak, from `s`). */
export const progressOf = (p: PetProgress | undefined, m: Milestone, s?: { settings: Settings; today: string }) =>
  m.by === 'visits' ? (s ? streakOf(s.settings.visits, s.today) : 0) : (p?.got ?? []).reduce((n, g) => n + (m.by === 'points' ? (g[2] ?? 0) : 1), 0);
/** How far along the clean-record way is: the days that counted (for a streak, since the last time something was overdue). */
export function altOf(p: PetProgress | undefined, m: Milestone): number {
  if (!m.or) return 0;
  const days = p?.alt ?? [];
  if (m.or.by === 'day') return days.length;
  const last = [...(p?.broke ?? [])].sort().pop() ?? '';
  return days.filter((d) => d > last).length;
}
const reachedBy = (p: PetProgress, m: Milestone) => progressOf(p, m) >= m.goal || (!!m.or && altOf(p, m) >= m.or.goal);

const ms = (iso?: string) => (iso ? Date.parse(iso) : NaN);
/** When it was last set up as it is: its type, due date and importance. */
const shaped = (a: Assignment) => a.shapedAt ?? ms(a.createdAt);
/** Real work: not one of the samples, and not an event. */
const real = (a: Assignment) => !a.id.startsWith('sample-') && a.type !== 'event';
/** When it's due (ms). */
const dueAt = (a: Assignment) => daysUntilDue(a.dueDate, 0, a.dueTime) * DAY;
/** Finished, for real: still done SETTLE later, and on your list as it is for AGED before that. */
export function counts(a: Assignment, now: number): boolean {
  const done = ms(a.completedAt);
  return a.completed && real(a) && done <= now - SETTLE && shaped(a) <= done - AGED;
}
/** Was it overdue at any point between `from` and `to`? Only if it was on your list (as it is) before it went late. */
function lateBetween(x: Assignment, from: number, to: number): boolean {
  const due = dueAt(x);
  return real(x) && shaped(x) < due && due < to && !(x.completed && ms(x.completedAt) <= Math.max(from, due));
}
/** Overdue at `when`, as things stood then. */
const lateAt = (x: Assignment, when: number) => lateBetween(x, when, when);
/** Did you study for it in the plan (for exams and projects)? */
const studied = (a: Assignment) => (a.planMinutes ?? 0) >= Math.max(STUDIED_MIN, a.estimatedMinutes * STUDIED);
/** The kitsune's points for it (an exam or a project you didn't study for is worth no more than a task). */
const pointsFor = (a: Assignment) => ((a.type === 'exam' || a.type === 'project') && !studied(a) ? 1 : POINTS[a.type]);

/** Deleting or pushing back something overdue spoils today's clean record. These are the settings with that noted (or the same ones). */
export function blot(s: Settings, a: Assignment | undefined, now: number): Settings {
  if (!a || !lateAt(a, now)) return s;
  const day = toISODate(new Date(now));
  if (s.petBlots?.includes(day)) return s;
  const floor = addDays(day, -LOOKBACK);
  return { ...s, petBlots: [...(s.petBlots ?? []).filter((d) => d >= floor), day] };
}

interface Scene {
  assignments: Assignment[];
  settings: Settings;
  plan?: DailyPlan;
  today: string;
}

/** Does finishing `a` count toward this pet's look? */
function suits(pet: PetKind, a: Assignment, s: Scene): boolean {
  const when = ms(a.completedAt);
  const day = toISODate(new Date(when));
  const sc = () => score(a, day, s.settings.dailyStudyMinutes, when, linesOf(s.settings));
  switch (pet) {
    case 'dragon': return sc().quadrant === 'do';
    case 'cerberus': return a.type === 'exam' && studied(a);
    case 'phoenix': return shaped(a) < dueAt(a) && dueAt(a) < when;
    case 'raiju': return daysBetween(day, a.dueDate) >= EARLY && shaped(a) <= when - DAY;
    case 'bunny': return sc().quadrant === 'quick';
    case 'redpanda': return a.type === 'project' && studied(a);
    case 'baku': return shaped(a) < dueAt(a) && dueAt(a) < when && !s.assignments.some((x) => x.id !== a.id && lateAt(x, when));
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
  const reachedNow: PetKind[] = [];
  const own = (pet: PetKind): PetProgress => {
    const w = was[pet];
    return (progress[pet] ??= { got: [...(w?.got ?? [])], ...(w?.at && { at: w.at }), ...(w?.alt && { alt: [...w.alt] }), ...(w?.broke && { broke: [...w.broke] }) });
  };
  const note = (pet: PetKind, list: 'alt' | 'broke', day: string) => {
    const l = (own(pet)[list] ??= []);
    if (!l.includes(day)) l.push(day), l.sort(), (changed = true);
  };
  const add = (pet: PetKind, key: string, day: string, pts?: number) => {
    const p = own(pet);
    if (p.got.some((g) => g[0] === key)) return;
    if (p.got.filter((g) => g[1] === day).length >= CAP) return; // (that's enough for one day)
    p.got.push(pts === undefined ? [key, day] : [key, day, pts]);
    changed = true;
  };
  for (const [pet, m] of Object.entries(MILESTONES) as [PetKind, Milestone][]) {
    const had = new Set((was[pet]?.got ?? []).map((g) => g[0]));
    if (m.by === 'task' || m.by === 'points') for (const a of done) if (!had.has(a.id) && suits(pet, a, s)) add(pet, a.id, dayOf(a), m.by === 'points' ? pointsFor(a) : undefined);
  }
  // A day at a time.
  const days = new Map<string, number>();
  for (const a of done) days.set(dayOf(a), (days.get(dayOf(a)) ?? 0) + 1);
  for (const [day, n] of days) {
    add('xiuhcoatl', `day:${day}`, day);
    if (n >= FEAST) add('wendigo', `day:${day}`, day);
  }
  // The clean-record ways: a day at a time, once it's over.
  const work = s.assignments.filter(real);
  if (work.length && (!was.phoenix?.at || !was.baku?.at)) {
    const blots = new Set(s.settings.petBlots ?? []);
    const floor = addDays(s.today, -LOOKBACK);
    const start = toISODate(new Date(Math.min(...work.map((a) => ms(a.createdAt)))));
    for (let d = start > floor ? start : floor; d < s.today; d = addDays(d, 1)) {
      const from = parseLocal(d).getTime();
      const to = parseLocal(addDays(d, 1)).getTime();
      const finished = days.has(d) && !blots.has(d);
      // The phoenix: anything overdue at all that day starts the streak over.
      const ph = was.phoenix;
      if (!ph?.at && !ph?.alt?.includes(d) && !ph?.broke?.includes(d)) {
        if (blots.has(d) || work.some((x) => lateBetween(x, from, to))) note('phoenix', 'broke', d);
        else if (finished) note('phoenix', 'alt', d);
      }
      // The baku: the day ends with a clean slate.
      if (!was.baku?.at && finished && !was.baku?.alt?.includes(d) && !work.some((x) => lateAt(x, to - 1))) note('baku', 'alt', d);
    }
  }
  // The whole day's plan done: it counts once it's stayed done a while.
  let planDone = s.settings.petPlanDone;
  if (planFinished(s)) {
    if (planDone?.day !== s.today) (planDone = { day: s.today, at: now }), (changed = true);
    else if (now - planDone.at >= SETTLE) add('unicorn', `plan:${s.today}`, s.today);
  } else if (planDone?.day === s.today) (planDone = undefined), (changed = true);

  // A long enough daily streak (at any point).
  for (const [pet, m] of Object.entries(MILESTONES) as [PetKind, Milestone][])
    if (m.by === 'visits' && !was[pet]?.at && (s.settings.visits?.best ?? 0) >= m.goal) (own(pet).at = s.today), (changed = true), reachedNow.push(pet);
  const reached: PetKind[] = [...reachedNow];
  for (const [pet, m] of Object.entries(MILESTONES) as [PetKind, Milestone][]) {
    const p = progress[pet];
    if (p && !p.at && reachedBy(p, m)) (p.at = s.today), reached.push(pet);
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
    const both = (k: 'alt' | 'broke') => (x[k] || y[k] ? { [k]: [...new Set([...(x[k] ?? []), ...(y[k] ?? [])])].sort() } : {});
    out[pet] = { got, ...(at && { at }), ...both('alt'), ...both('broke') };
  }
  return out;
}
