import type { Assignment } from '../types';
import { addDays, toISODate } from './dates';

/** Was this checked off on the (local) day `today`? `completedAt` is stored in UTC. */
export const completedOn = (a: Assignment, today: string) => a.completed && !!a.completedAt && toISODate(new Date(a.completedAt)) === today;

/** How far ahead a task shows without opening "later". */
export const TASKS_AHEAD_DAYS = 7;

/**
 * Tasks (the "no work" kind: forms to sign, things to bring…) for the Plan's to-do list,
 * soonest first. A repeating task shows what's due by today plus only its next one after
 * that, so a daily task doesn't fill the list.
 */
export function taskList(assignments: Assignment[], today: string): { now: Assignment[]; later: Assignment[]; done: Assignment[] } {
  const tasks = assignments.filter((a) => a.type === 'task');
  const seen = new Set<string>(); // repeating series whose next one is already listed
  const open = tasks
    .filter((a) => !a.completed)
    .sort((x, y) => x.dueDate.localeCompare(y.dueDate) || (x.dueTime ?? '24:00').localeCompare(y.dueTime ?? '24:00') || x.title.localeCompare(y.title))
    .filter((a) => {
      if (!a.recurrenceId || a.dueDate <= today) return true;
      if (seen.has(a.recurrenceId)) return false;
      seen.add(a.recurrenceId);
      return true;
    });
  const until = addDays(today, TASKS_AHEAD_DAYS);
  return {
    now: open.filter((a) => a.dueDate <= until),
    later: open.filter((a) => a.dueDate > until),
    done: tasks.filter((a) => completedOn(a, today)),
  };
}
