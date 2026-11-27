import type { Assignment, DailyPlan, PlanBlock, PlanSegment, Settings } from '../types';
import { hhmmToMin, minToHHMM } from './dates';
import { score } from './scoring';

export interface PlanOptions {
  /** Minutes since midnight; when later than studyStartTime, the plan starts at the next quarter hour. */
  nowMin?: number;
  /** Override the budget (used when regenerating around already-done blocks). */
  budgetMinutes?: number;
  /** Earliest start, minutes since midnight. */
  startAtMin?: number;
}

const ceil15 = (m: number) => Math.ceil(m / 15) * 15;
let seq = 0;
const blockId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Step 1–4: decide how many minutes each task gets today. */
export function allocate(assignments: Assignment[], settings: Settings, today: string, budget: number) {
  const active = assignments
    .filter((a) => !a.completed && a.type !== 'event') // events are commitments, not study work
    .map((a) => ({ a, s: score(a, today, settings.dailyStudyMinutes) }))
    .filter((x) => x.s.remaining > 0)
    .sort((x, y) => y.s.P - x.s.P || x.a.dueDate.localeCompare(y.a.dueDate));

  const alloc = new Map<string, number>();
  const overload: PlanSegment[] = [];
  let used = 0;

  // Required quotas
  for (const { a, s } of active) {
    const workDays = Math.max(s.d, 1);
    const quota = Math.min(s.remaining, ceil15(s.remaining / workDays));
    let give = Math.min(quota, Math.max(budget - used, 0));
    if (give < quota && give < 15) give = 0; // no tiny leftover fragments
    if (give > 0) {
      alloc.set(a.id, give);
      used += give;
    }
    if (quota - give > 0) overload.push({ assignmentId: a.id, minutes: quota - give });
  }

  // Pull ahead: at most one extra block per task
  for (const { a, s } of active) {
    const left = budget - used;
    if (left <= 0) break;
    const already = alloc.get(a.id) ?? 0;
    const rest = s.remaining - already;
    const extra = Math.min(rest, settings.blockMinutes, left);
    if (extra > 0 && (extra >= 15 || extra === rest)) {
      alloc.set(a.id, already + extra);
      used += extra;
    }
  }

  // Keep priority order for chunking
  const ordered: PlanSegment[] = active
    .filter(({ a }) => alloc.has(a.id))
    .map(({ a }) => ({ assignmentId: a.id, minutes: alloc.get(a.id)! }));

  return { ordered, overload, overloadMinutes: overload.reduce((t, o) => t + o.minutes, 0) };
}

/** Step 5: pack allocations into study blocks. */
export function chunk(pieces: PlanSegment[], blockMinutes: number): PlanSegment[][] {
  const blocks: PlanSegment[][] = [];
  let cur: PlanSegment[] = [];
  let curMin = 0;
  const close = () => {
    if (cur.length) blocks.push(cur);
    cur = [];
    curMin = 0;
  };
  for (const p of pieces) {
    let m = p.minutes;
    if (m <= 25 && m > blockMinutes - curMin && curMin > 0) close();
    while (m > 0) {
      const take = Math.min(m, blockMinutes - curMin);
      const last = cur[cur.length - 1];
      if (last && last.assignmentId === p.assignmentId) last.minutes += take;
      else cur.push({ assignmentId: p.assignmentId, minutes: take });
      curMin += take;
      m -= take;
      if (curMin >= blockMinutes) close();
    }
  }
  close();
  return blocks;
}

/** Step 6: add times and breaks. */
export function layout(studyBlocks: PlanSegment[][], settings: Settings, startMin: number): PlanBlock[] {
  const out: PlanBlock[] = [];
  let t = startMin;
  studyBlocks.forEach((segs, i) => {
    const len = segs.reduce((s, x) => s + x.minutes, 0);
    out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + len), kind: 'study', segments: segs, done: false });
    t += len;
    if (i < studyBlocks.length - 1) {
      out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + settings.breakMinutes), kind: 'break', segments: [], done: false });
      t += settings.breakMinutes;
    }
  });
  return out;
}

export function generatePlan(
  assignments: Assignment[],
  settings: Settings,
  today: string,
  opts: PlanOptions = {},
): DailyPlan {
  const budget = opts.budgetMinutes ?? settings.dailyStudyMinutes;
  const { ordered, overload, overloadMinutes } = allocate(assignments, settings, today, budget);
  let start = hhmmToMin(settings.studyStartTime);
  if (opts.nowMin !== undefined && opts.nowMin > start) start = ceil15(opts.nowMin);
  if (opts.startAtMin !== undefined) start = Math.max(start, opts.startAtMin);
  const blocks = layout(chunk(ordered, settings.blockMinutes), settings, start);
  return { date: today, blocks, locked: false, overloadMinutes, overload };
}

/** Rebuild the unchecked part of a plan, keeping completed blocks. */
export function regenerateRemaining(
  plan: DailyPlan,
  assignments: Assignment[],
  settings: Settings,
  nowMin?: number,
): DailyPlan {
  const doneBlocks = plan.blocks.filter((b) => b.kind === 'study' && b.done);
  if (!doneBlocks.length) {
    return generatePlan(assignments, settings, plan.date, { nowMin });
  }
  const usedMin = doneBlocks.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const lastEnd = Math.max(...doneBlocks.map((b) => hhmmToMin(b.end)));
  const fresh = generatePlan(assignments, settings, plan.date, {
    nowMin,
    budgetMinutes: Math.max(settings.dailyStudyMinutes - usedMin, 0),
    startAtMin: lastEnd + settings.breakMinutes,
  });
  const merged: PlanBlock[] = [];
  doneBlocks.forEach((b, i) => {
    merged.push(b);
    if (i < doneBlocks.length - 1 || fresh.blocks.length) {
      const s = hhmmToMin(b.end);
      merged.push({ id: blockId(), start: b.end, end: minToHHMM(s + settings.breakMinutes), kind: 'break', segments: [], done: false });
    }
  });
  return { ...fresh, blocks: [...merged, ...fresh.blocks], locked: true };
}
