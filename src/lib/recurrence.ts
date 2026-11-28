/**
 * Recurrence is materialized, not rule-based: a recurring entry simply creates
 * several independent dated occurrences up front (one Assignment each). Every
 * occurrence then works everywhere — matrix, plan, completion — with no special
 * handling. Occurrences of one series share a `recurrenceId` so they can be
 * deleted together.
 */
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
  count: number; // total occurrences, including the first
}

export const NO_RECUR: RecurValue = { freq: 'none', count: 4 };

export const MAX_OCCURRENCES = 60;

/** A short id shared by every occurrence of one recurring entry. */
export const seriesId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const isWeekend = (iso: string) => {
  const g = parseLocal(iso).getDay();
  return g === 0 || g === 6;
};

/** Expand a start date into the list of occurrence dates (includes the start). */
export function recurDates(startISO: string, freq: RecurFreq, count: number): string[] {
  const n = Math.max(1, Math.min(Math.round(count) || 1, MAX_OCCURRENCES));
  if (freq === 'none' || n === 1) return [startISO];
  const out = [startISO];
  let d = startISO;
  while (out.length < n) {
    if (freq === 'daily') d = addDays(d, 1);
    else if (freq === 'weekly') d = addDays(d, 7);
    else if (freq === 'biweekly') d = addDays(d, 14);
    else {
      do {
        d = addDays(d, 1);
      } while (isWeekend(d));
    }
    out.push(d);
  }
  return out;
}

/**
 * Expand one import candidate into its recurring occurrences. The first keeps
 * the original sourceId (so re-imports still dedupe); later ones get a suffix.
 */
export function expandCand<T extends { sourceId: string; dueDate: string; recurrenceId?: string }>(c: T, r: RecurValue): T[] {
  const dates = recurDates(c.dueDate, r.freq, r.count);
  if (dates.length <= 1) return [c];
  const rid = seriesId();
  return dates.map((dueDate, i) => ({ ...c, dueDate, sourceId: i === 0 ? c.sourceId : `${c.sourceId}:r${i}`, recurrenceId: rid }));
}
