/**
 * Recurrence is materialized: every occurrence is an ordinary dated Assignment, so
 * it works everywhere (matrix, plan, completion) with no special handling.
 * Occurrences of one series share a `recurrenceId`.
 *
 *  - "× N times" creates all N up front.
 *  - "Forever" marks each occurrence with `repeat` (the frequency) and keeps a rolling
 *    window filled: `topUpSeries` adds the next ones as time passes, about two weeks
 *    ahead. Their ids come from the series + date, so two devices topping up the same
 *    series make the same items (sync sees one copy), and a deleted occurrence leaves
 *    a tombstone under that id, so it isn't made again.
 */
import type { Assignment, Tombstone } from '../types';
import { addDays, parseLocal } from './dates';

export type RecurFreq = 'none' | 'daily' | 'weekly' | 'weekdays' | 'biweekly';

export const RECUR_META: Record<RecurFreq, string> = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekdays: 'Every weekday (Mon–Fri)',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
};

export interface RecurValue {
  freq: RecurFreq;
  count: number; // total occurrences, including the first (ignored when forever)
  forever?: boolean; // keep making new occurrences with no end
}

export const NO_RECUR: RecurValue = { freq: 'none', count: 4, forever: true };

/** Lower-case "every week" etc., for labels. */
export const freqLabel = (f: RecurFreq) => (f === 'weekdays' ? 'every weekday' : RECUR_META[f].toLowerCase());

/** How far ahead a forever series keeps occurrences (it always has at least 2 upcoming). */
export const SERIES_AHEAD_DAYS = 14;

export const MAX_OCCURRENCES = 60;

/** A short id shared by every occurrence of one recurring entry. */
export const seriesId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const isWeekend = (iso: string) => {
  const g = parseLocal(iso).getDay();
  return g === 0 || g === 6;
};

/** The occurrence date after `d`. */
export function nextDate(d: string, freq: RecurFreq): string {
  if (freq === 'daily') return addDays(d, 1);
  if (freq === 'weekly') return addDays(d, 7);
  if (freq === 'biweekly') return addDays(d, 14);
  let n = addDays(d, 1);
  while (isWeekend(n)) n = addDays(n, 1);
  return n;
}

/** Expand a start date into the list of occurrence dates (includes the start). */
export function recurDates(startISO: string, freq: RecurFreq, count: number): string[] {
  const n = Math.max(1, Math.min(Math.round(count) || 1, MAX_OCCURRENCES));
  if (freq === 'none' || n === 1) return [startISO];
  const out = [startISO];
  while (out.length < n) out.push(nextDate(out[out.length - 1], freq));
  return out;
}

/**
 * The occurrences forever-series still need so each reaches SERIES_AHEAD_DAYS past
 * today (and has at least 2 upcoming). New ones copy the latest occurrence. Dates
 * missed while the app was closed are skipped, not back-filled. [] when all are full.
 */
export function topUpSeries(assignments: Assignment[], deleted: Tombstone[] | undefined, today: string, now: number): Assignment[] {
  const groups = new Map<string, Assignment[]>();
  for (const a of assignments) {
    if (!a.recurrenceId || !a.repeat) continue;
    const g = groups.get(a.recurrenceId);
    if (g) g.push(a);
    else groups.set(a.recurrenceId, [a]);
  }
  if (!groups.size) return [];
  const ids = new Set(assignments.map((a) => a.id));
  const dead = new Set((deleted ?? []).map((t) => t.id));
  const horizon = addDays(today, SERIES_AHEAD_DAYS);
  const out: Assignment[] = [];
  for (const [rid, list] of groups) {
    const last = list.reduce((x, y) => (y.dueDate > x.dueDate ? y : x));
    const freq = last.repeat!;
    let upcoming = list.filter((a) => a.dueDate >= today).length;
    let d = last.dueDate;
    for (let guard = 0; (d < horizon || upcoming < 2) && guard < 2000; guard++) {
      d = nextDate(d, freq);
      if (d < today) continue; // missed while away — start again from today
      const id = `${rid}@${d}`;
      if (ids.has(id) || dead.has(id)) continue; // already here, or deleted on purpose
      const { completedAt: _c, sourceId: _s, ...rest } = last;
      out.push({ ...rest, id, dueDate: d, minutesLogged: 0, completed: false, updatedAt: now });
      upcoming++;
    }
  }
  return out;
}

/**
 * Expand one import candidate into its recurring occurrences. The first keeps
 * the original sourceId (so re-imports still dedupe); later ones get a suffix.
 */
export function expandCand<T extends { sourceId: string; dueDate: string; recurrenceId?: string; repeat?: RecurFreq }>(c: T, r: RecurValue): T[] {
  if (r.freq !== 'none' && r.forever) return [{ ...c, recurrenceId: seriesId(), repeat: r.freq }]; // the rest follow automatically
  const dates = recurDates(c.dueDate, r.freq, r.count);
  if (dates.length <= 1) return [c];
  const rid = seriesId();
  return dates.map((dueDate, i) => ({ ...c, dueDate, sourceId: i === 0 ? c.sourceId : `${c.sourceId}:r${i}`, recurrenceId: rid }));
}
