// ── The daily streak: how many days in a row you've been in Miridian ──
//
// A day counts the first time you use the app that day (a click, a key, or coming back to the tab), not just because a
// tab was left open overnight. The days themselves are kept (the recent ones), so two devices' streaks join up when
// they sync: one in the morning on your phone and one in the evening on your laptop are the same day.

import { addDays } from './dates';

export interface Visits {
  /** The days you were in (recent ones, and all of the current run), oldest first. */
  days: string[];
  /** The longest run there's ever been. */
  best: number;
}

/** How long a run ends on `today` (or yesterday, if you haven't been in yet today): 0 if it's broken. */
export function streakOf(v: Visits | undefined, today: string): number {
  const had = new Set(v?.days ?? []);
  let d = had.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (had.has(d)) n++, (d = addDays(d, -1));
  return n;
}

/** Days kept besides the current run (so another device's can still join up). */
const KEEP = 60;
const trim = (days: string[], today: string) => {
  const run = streakOf({ days, best: 0 }, today);
  const floor = addDays(today, -Math.max(KEEP, run + 1));
  return days.filter((d) => d >= floor);
};

/** You were in today. The same visits if it already counted. */
export function visit(v: Visits | undefined, today: string): Visits {
  if (v?.days.includes(today)) return v;
  const days = trim([...(v?.days ?? []), today].sort(), today);
  return { days, best: Math.max(v?.best ?? 0, streakOf({ days, best: 0 }, today)) };
}

/** Two devices' streaks together: every day either was in. */
export function mergeVisits(a: Visits | undefined, b: Visits | undefined, today: string): Visits | undefined {
  if (!a || !b) return a ?? b;
  const days = trim([...new Set([...a.days, ...b.days])].sort(), today);
  return { days, best: Math.max(a.best, b.best, streakOf({ days, best: 0 }, today)) };
}
