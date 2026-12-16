/**
 * Undo history for adding, deleting and checking off assignments.
 * Each step remembers only the assignments it touched, so undoing one leaves everything else
 * (later edits, changes synced from another device) alone. Kept in memory: a reload starts fresh.
 */
import type { Assignment } from '../types';

export type StepKind = 'add' | 'delete' | 'complete' | 'reopen';
interface Change {
  id: string;
  before?: Assignment; // missing: it didn't exist
  after?: Assignment; // missing: it was deleted
  at: number; // where in the list it was
}
export interface Step {
  key: number;
  kind: StepKind;
  label: string;
  changes: Change[];
  /** A repeating one that was added: undoing it takes later occurrences made since, too. */
  series: string[];
}
export const MAX_STEPS = 50;

let seq = 0;
/** What an action changed, by comparing the list before and after (`only`: just these ids). */
export function makeStep(kind: StepKind, label: string, before: Assignment[], after: Assignment[], only?: string[]): Step {
  const was = new Map(before.map((a, at) => [a.id, { a, at }]));
  const is = new Map(after.map((a, at) => [a.id, { a, at }]));
  const changes: Change[] = [];
  for (const id of new Set([...was.keys(), ...is.keys()])) {
    const [b, n] = [was.get(id), is.get(id)];
    if (b?.a === n?.a || (only && !only.includes(id))) continue;
    changes.push({ id, before: b?.a, after: n?.a, at: (b ?? n)!.at });
  }
  const series = kind === 'add' ? [...new Set(changes.flatMap((c) => c.after?.recurrenceId ?? []))] : [];
  return { key: ++seq, kind, label, changes, series };
}

/** `a` with only what the step changed about it put to `to` (newer edits to anything else stay). */
function patch(a: Assignment, from: Assignment, to: Assignment): Assignment {
  const out = { ...a } as Record<string, unknown>;
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)]) as Set<keyof Assignment>)
    if (k !== 'updatedAt' && from[k] !== to[k]) {
      if (to[k] === undefined) delete out[k];
      else out[k] = to[k];
    }
  return out as unknown as Assignment;
}

/**
 * Take a step back (or forward again). Returns the new list, the ids that changed, and the step
 * to keep for going the other way: it remembers removed items as they were just now, so an
 * assignment edited since it was added comes back with those edits.
 */
export function applyStep(list: Assignment[], step: Step, way: 'undo' | 'redo'): { list: Assignment[]; ids: string[]; step: Step } {
  const [to, from] = way === 'undo' ? (['before', 'after'] as const) : (['after', 'before'] as const);
  const at = new Map(list.map((a, i) => [a.id, i]));
  const changes = step.changes.map((c) => ({ ...c }));
  if (way === 'undo' && step.series.length)
    list.forEach((a, i) => {
      if (a.recurrenceId && step.series.includes(a.recurrenceId) && !changes.some((c) => c.id === a.id)) changes.push({ id: a.id, after: a, at: i });
    });
  const ids: string[] = [];
  const gone = new Set<string>();
  const swap = new Map<string, Assignment>();
  const back: Change[] = [];
  for (const c of changes) {
    const i = at.get(c.id);
    const now = i === undefined ? undefined : list[i];
    if (!c[to]) {
      if (!now) continue;
      c[from] = now;
      c.at = i!;
      gone.add(c.id);
    } else if (now) {
      if (!c[from]) continue; // it's already back
      swap.set(c.id, patch(now, c[from]!, c[to]!));
    } else if (c[from]) continue; // deleted since: nothing to change
    else back.push(c);
    ids.push(c.id);
  }
  const next = list.filter((a) => !gone.has(a.id)).map((a) => swap.get(a.id) ?? a);
  for (const c of back.sort((a, b) => a.at - b.at)) next.splice(Math.min(c.at, next.length), 0, c[to]!);
  return { list: next, ids, step: { ...step, changes } };
}
