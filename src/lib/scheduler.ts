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
  /** Only plan these assignments (your own choice for today). Unset/empty = pick by priority. */
  picks?: string[];
  /** Mid-day rebuild: what's already in today's kept blocks (see TodaySoFar). */
  today?: TodaySoFar;
}

/**
 * Study already in today's plan before the part being re-planned, per assignment:
 * `kept` = all of it (checked off or not), `unchecked` = the part not yet logged as done.
 */
export interface TodaySoFar {
  kept: Map<string, number>;
  unchecked: Map<string, number>;
}

const ceil15 = (m: number) => Math.ceil(m / 15) * 15;
/** Is this task in the block checked off? (Older plans only marked the whole block.) */
export const segDone = (b: PlanBlock, x: PlanSegment) => b.done || !!x.done;
/** Is any of the block's work checked off? */
export const anyDone = (b: PlanBlock) => b.kind === 'study' && b.segments.some((x) => segDone(b, x));
/** Split `total` minutes into `n` parts in 5-minute steps (any odd minutes go to the first). */
export function splitEven(total: number, n: number): number[] {
  const steps = Math.floor(total / 5);
  const out = Array.from({ length: n }, (_, i) => (Math.floor(steps / n) + (i < steps % n ? 1 : 0)) * 5);
  out[0] += total - steps * 5;
  return out;
}

/** Last minute of the day: a plan never runs past midnight. */
export const DAY_END = 24 * 60 - 1;
/** The study end time in minutes (capped at 11:59 PM). */
export const studyEndMin = (settings: Settings) => Math.min(hhmmToMin(settings.studyEndTime || '23:00') || DAY_END, DAY_END);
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
      return { start, end: Math.min(start + Math.max(a.estimatedMinutes, 15), DAY_END), assignmentId: a.id }; // shown up to midnight
    })
    .sort((x, y) => x.start - y.start || x.end - y.end);
}

/** Step 1–4: decide how many minutes each task gets today. */
export function allocate(assignments: Assignment[], settings: Settings, today: string, budget: number, picks?: string[], sofar?: TodaySoFar) {
  const chosen = picks?.length ? new Set(picks) : null;
  const active = assignments
    .filter((a) => !a.completed && a.type !== 'event' && a.type !== 'task') // events are commitments, tasks are 0-time markers — neither is study work
    .filter((a) => !chosen || chosen.has(a.id))
    .map((a) => {
      const s = score(a, today, settings.dailyStudyMinutes);
      const kept = sofar?.kept.get(a.id) ?? 0;
      const unchecked = sofar?.unchecked.get(a.id) ?? 0;
      // Left to plan (unchecked kept minutes are already planned), and what was left at the
      // start of today (checked-off minutes are already logged) — today's share comes from that.
      const dayStart = s.remaining + kept - unchecked;
      const share = ceil15(dayStart / Math.max(s.d, 1)); // today's share of the work
      return { a, s: { ...s, remaining: Math.max(s.remaining - unchecked, 0) }, share, kept };
    })
    .filter((x) => x.s.remaining > 0)
    .sort((x, y) => y.s.P - x.s.P || x.a.dueDate.localeCompare(y.a.dueDate));

  const alloc = new Map<string, number>();
  const overload: PlanSegment[] = [];
  let used = 0;

  // Required quotas
  for (const { a, s, share, kept } of active) {
    // Today's share, minus whatever of it the kept part of the plan already covers.
    const quota = Math.min(s.remaining, Math.max(share - kept, 0));
    if (quota <= 0) continue;
    let give = Math.min(quota, Math.max(budget - used, 0));
    if (give < quota && give < 15) give = 0; // no tiny leftover fragments
    if (give > 0) {
      alloc.set(a.id, give);
      used += give;
    }
    if (quota - give > 0) overload.push({ assignmentId: a.id, minutes: quota - give });
  }

  // Pull ahead: at most one extra block per task — or, for work you chose yourself,
  // as much as is left of it, so your budget goes to what you picked.
  for (const { a, s, share, kept } of active) {
    const left = budget - used;
    if (left <= 0) break;
    const already = alloc.get(a.id) ?? 0;
    const rest = s.remaining - already;
    const pulledToday = Math.max(kept - share, 0); // extra it already got in the kept part
    const extra = Math.min(rest, chosen ? rest : Math.max(settings.blockMinutes - pulledToday, 0), left);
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
 *
 * Study stays inside the study window: nothing runs past `endMin`. A block that would
 * is shortened to fit (if at least 15 minutes are left), and whatever doesn't fit is
 * added to `cut`. Events are still shown after the end time — they're commitments.
 */
export function layout(
  studyBlocks: PlanSegment[][],
  settings: Settings,
  startMin: number,
  events: BusyBlock[] = [],
  endMin: number = DAY_END,
  cut: PlanSegment[] = [],
): PlanBlock[] {
  const out: PlanBlock[] = [];
  const len = (segs: PlanSegment[]) => segs.reduce((s, x) => s + x.minutes, 0);
  const drop = (segs: PlanSegment[]) => segs.forEach((x) => x.minutes > 0 && cut.push({ ...x }));
  let t = startMin;
  let bi = 0; // next study block
  let ei = 0; // next event (events are sorted by start)
  let needBreak = false; // a break is owed before the next study block

  while (bi < studyBlocks.length || ei < events.length) {
    const ev = ei < events.length ? events[ei] : null;
    const sb = bi < studyBlocks.length ? studyBlocks[bi] : null;

    if (sb) {
      const pre = needBreak ? settings.breakMinutes : 0;
      const full = len(sb);
      const room = endMin - t - pre; // minutes left before the study end time
      if (room < Math.min(15, full)) {
        // The study window is over: everything still unplaced didn't fit today.
        studyBlocks.slice(bi).forEach(drop);
        bi = studyBlocks.length;
        continue;
      }
      const studyMin = Math.min(full, room);
      if (!ev || t + pre + studyMin <= ev.start) {
        if (studyMin < full) {
          // Last block of the window: shorten it to fit; the rest (and anything after) is cut.
          let left = studyMin;
          const keep: PlanSegment[] = [];
          for (const x of sb) {
            const take = Math.min(x.minutes, left);
            if (take > 0) keep.push({ ...x, minutes: take });
            if (x.minutes > take) cut.push({ ...x, minutes: x.minutes - take });
            left -= take;
          }
          studyBlocks.slice(bi + 1).forEach(drop);
          studyBlocks = [...studyBlocks.slice(0, bi), keep];
        }
        const segs = studyBlocks[bi];
        if (needBreak) {
          out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + settings.breakMinutes), kind: 'break', segments: [], done: false });
          t += settings.breakMinutes;
        }
        out.push({ id: blockId(), start: minToHHMM(t), end: minToHHMM(t + studyMin), kind: 'study', segments: segs, done: false });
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
  const { ordered, overload } = allocate(assignments, settings, today, budget, opts.picks, opts.today);
  let start = hhmmToMin(settings.studyStartTime);
  if (opts.nowMin !== undefined && opts.nowMin > start) start = ceil15(opts.nowMin);
  if (opts.startAtMin !== undefined) start = Math.max(start, opts.startAtMin);
  const endMin = studyEndMin(settings);
  const events = busyToday(assignments, today).filter((e) => e.end > start);
  const cut: PlanSegment[] = [];
  const blocks = layout(chunk(ordered, settings.blockMinutes), settings, start, events, endMin, cut);
  // Study that didn't fit before the end time joins the "didn't fit today" list.
  const all = new Map<string, number>();
  for (const o of [...overload, ...cut]) all.set(o.assignmentId, (all.get(o.assignmentId) ?? 0) + o.minutes);
  const merged = [...all].map(([assignmentId, minutes]) => ({ assignmentId, minutes }));
  const overloadMinutes = merged.reduce((t, o) => t + o.minutes, 0);
  const picks = opts.picks?.length ? opts.picks : undefined;
  return { date: today, blocks, locked: false, overloadMinutes, overload: merged, windowCut: cut.length > 0, ...(picks && { picks }) };
}

/**
 * Cut a block down to [from, to]: a study block keeps its first minutes (in order).
 * The block remembers its original size (`full`), so a later, wider window restores it.
 */
function trimBlock(block: PlanBlock, from: number, to: number): PlanBlock {
  const { full, ...rest } = block;
  const b: PlanBlock = full ? { ...rest, ...full } : rest;
  const s = hhmmToMin(b.start);
  let e = hhmmToMin(b.end);
  if (e <= s) e = DAY_END;
  if (s >= from && e <= to) return full ? b : block;
  const ns = Math.max(s, from);
  const ne = Math.min(e, to);
  let left = ne - ns;
  const segments: PlanSegment[] = [];
  if (b.kind === 'study') {
    for (const x of b.segments) {
      const take = Math.min(x.minutes, left);
      if (take > 0) segments.push({ ...x, minutes: take });
      left -= take;
    }
  }
  return {
    ...b,
    start: minToHHMM(ns),
    end: minToHHMM(ne),
    segments: b.kind === 'study' ? segments : b.segments,
    full: { start: b.start, end: b.end, segments: b.segments },
  };
}

/**
 * Rebuild today's plan without touching what has already happened. Every block that
 * has started (past ones and the one running now) stays where it is, as does anything
 * up to the last checked-off or hand-edited block; only the part after that is planned again. So
 * changing a setting never stops the running block or wipes the morning's work.
 *
 * The study window still wins, though: unchecked study (and breaks) outside the new
 * start–end time is removed, and a block the new time cuts into is shortened — the
 * running block too, whose timer then counts down to the new end. Checked-off work
 * and events stay as they were.
 *
 * Study minutes already in the kept part count against today's budget, and unchecked
 * ones count as planned for their task so it isn't scheduled twice.
 */
export function rebuildPlan(
  plan: DailyPlan,
  assignments: Assignment[],
  settings: Settings,
  nowMin: number,
): DailyPlan {
  const byId = new Map(assignments.map((a) => [a.id, a]));
  // How far the plan is frozen: through the last block that has started or is checked off.
  let freeze = -1;
  let prevStart = -1;
  for (let i = 0; i < plan.blocks.length; i++) {
    const b = plan.blocks[i];
    const s = hhmmToMin(b.start);
    if (s < prevStart) break; // an old plan that wrapped past midnight — ignore the rest
    prevStart = s;
    if (s <= nowMin || (b.kind === 'study' && (anyDone(b) || b.edited))) freeze = i;
  }
  const picks = plan.picks?.filter((id) => byId.has(id));
  // Tidy the kept part: drop work for deleted assignments and events that were removed,
  // and fit unchecked study and breaks into the current study window.
  const winStart = hhmmToMin(settings.studyStartTime);
  const winEnd = studyEndMin(settings);
  const kept: PlanBlock[] = [];
  const picked = picks?.length ? new Set(picks) : null;
  for (const b of plan.blocks.slice(0, freeze + 1)) {
    if (b.kind === 'event') {
      if (byId.get(b.segments[0]?.assignmentId ?? '')?.type === 'event') kept.push(b);
      continue;
    }
    let block = b;
    if (b.kind === 'study') {
      // A block that hasn't finished yet only works on what you chose in "Work on":
      // unchecked work for anything you un-ticked there comes out (finished blocks stay as history).
      const s = hhmmToMin(b.start);
      let e = hhmmToMin(b.end);
      if (e <= s) e = DAY_END;
      const open = e > nowMin;
      const segments = b.segments.filter(
        (x) => byId.has(x.assignmentId) && (segDone(b, x) || !open || !picked || picked.has(x.assignmentId)),
      );
      if (!segments.length) continue;
      if (segments.length !== b.segments.length) {
        const { full: _full, ...rest } = b; // its old size held the removed work
        const mins = segments.reduce((t, x) => t + x.minutes, 0);
        block = { ...rest, segments, end: minToHHMM(Math.min(s + mins, DAY_END)) };
      }
      if (anyDone(b)) {
        kept.push(block); // has work you checked off — never moved or trimmed
        continue;
      }
    }
    const size = block.full ?? block;
    const s = hhmmToMin(size.start);
    let e = hhmmToMin(size.end);
    if (e <= s) e = DAY_END;
    if (e <= winStart || s >= winEnd) continue; // wholly outside the study window
    block = trimBlock(block, winStart, winEnd);
    if (hhmmToMin(block.end) > hhmmToMin(block.start)) kept.push(block);
  }
  while (kept.length && kept[kept.length - 1].kind === 'break' && hhmmToMin(kept[kept.length - 1].start) > nowMin) kept.pop();
  if (!kept.some((b) => b.kind !== 'break')) return generatePlan(assignments, settings, plan.date, { nowMin, picks });

  const last = kept[kept.length - 1];
  const lastStart = hhmmToMin(last.start);
  let lastEnd = hhmmToMin(last.end);
  if (lastEnd <= lastStart) lastEnd = DAY_END;

  // Budget and per-task progress, counting what's already in the kept part: each task's
  // minutes there count toward its share of today, so it isn't given a second share.
  let used = 0;
  const today: TodaySoFar = { kept: new Map(), unchecked: new Map() };
  for (const b of kept) {
    if (b.kind !== 'study') continue;
    for (const x of b.segments) {
      used += x.minutes;
      today.kept.set(x.assignmentId, (today.kept.get(x.assignmentId) ?? 0) + x.minutes);
      if (!segDone(b, x)) today.unchecked.set(x.assignmentId, (today.unchecked.get(x.assignmentId) ?? 0) + x.minutes);
    }
  }

  const breakAfter = last.kind === 'study' ? settings.breakMinutes : 0;
  const fresh = generatePlan(assignments, settings, plan.date, {
    today,
    nowMin: nowMin >= lastEnd ? nowMin : undefined, // in a gap: start from now; else right after the running block
    budgetMinutes: Math.max(settings.dailyStudyMinutes - used, 0),
    startAtMin: lastEnd + breakAfter,
    picks,
  });
  const blocks = [...kept];
  if (breakAfter && fresh.blocks.length) {
    const end = Math.min(lastEnd + breakAfter, hhmmToMin(fresh.blocks[0].start));
    if (end > lastEnd) blocks.push({ id: blockId(), start: minToHHMM(lastEnd), end: minToHHMM(end), kind: 'break', segments: [], done: false });
  }
  blocks.push(...fresh.blocks);
  return { ...fresh, blocks, locked: blocks.some(anyDone) };
}
