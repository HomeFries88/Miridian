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

/** A fixed, timed commitment that the plan must schedule study around. */
interface BusyBlock {
  start: number; // minutes since midnight
  end: number;
  assignmentId: string;
}

/** Today's timed events become busy windows: [startTime, startTime + length]. */
export function busyToday(assignments: Assignment[], today: string): BusyBlock[] {
  return assignments
    .filter((a) => a.type === 'event' && !a.completed && a.dueDate === today && a.dueTime)
    .map((a) => {
      const start = hhmmToMin(a.dueTime!);
      return { start, end: start + Math.max(a.estimatedMinutes, 15), assignmentId: a.id };
    })
    .sort((x, y) => x.start - y.start || x.end - y.end);
}

/** Step 1–4: decide how many minutes each task gets today. */
export function allocate(assignments: Assignment[], settings: Settings, today: string, budget: number) {
  const active = assignments
    .filter((a) => !a.completed && a.type !== 'event' && a.type !== 'task') // events are commitments, tasks are 0-time markers — neither is study work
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

/**
 * Step 6: add times and breaks, threading study blocks into the gaps around any
 * fixed events. Study never overlaps an event; when a study block won't fit before
 * the next event, the event is placed first and study resumes after it. An event
 * stands in for a break, so no extra break is inserted next to one.
 */
export function layout(studyBlocks: PlanSegment[][], settings: Settings, startMin: number, events: BusyBlock[] = []): PlanBlock[] {
  const out: PlanBlock[] = [];
  const len = (segs: PlanSegment[]) => segs.reduce((s, x) => s + x.minutes, 0);
  let t = startMin;
  let bi = 0; // next study block
  let ei = 0; // next event (events are sorted by start)
  let needBreak = false; // a break is owed before the next study block

  while (bi < studyBlocks.length || ei < events.length) {
    const ev = ei < events.length ? events[ei] : null;
    const sb = bi < studyBlocks.length ? studyBlocks[bi] : null;

    if (sb) {
      const pre = needBreak ? settings.breakMinutes : 0;
      const studyMin = len(sb);
      if (!ev || t + pre + studyMin <= ev.start) {
        if (needBreak) {
          out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + settings.breakMinutes), kind: 'break', segments: [], done: false });
          t += settings.breakMinutes;
        }
        out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + studyMin), kind: 'study', segments: sb, done: false });
        t += studyMin;
        bi++;
        needBreak = true;
        continue;
      }
    }

    if (ev) {
      out.push({
        id: blockId(),
        start: minToHHMM(ev.start),
        end: minToHHMM(ev.end),
        kind: 'event',
        segments: [{ assignmentId: ev.assignmentId, minutes: ev.end - ev.start }],
        done: false,
      });
      t = Math.max(t, ev.end);
      ei++;
      needBreak = false; // the event itself is the break
      continue;
    }

    break; // nothing left that fits — safety
  }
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
  const events = busyToday(assignments, today).filter((e) => e.end > start);
  const blocks = layout(chunk(ordered, settings.blockMinutes), settings, start, events);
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
