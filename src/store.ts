import { THEME_STARS, blockStars, emitMoment, finishStars, partStars } from './lib/moments';
import { blot, settle } from './lib/milestones';
import { visit } from './lib/streak';
import { settleSeason } from './lib/seasons';
import { COATS, outfitName } from './lib/petArt';
import { LOOKS, type PetKind } from './lib/petArt';
import { MAX_STEPS, applyStep, makeStep, type Step, type StepKind } from './lib/history';
import { useSyncExternalStore } from 'react';
import type { Assignment, AssignmentType, DailyPlan, PersistedState, PlanBlock, PlanSegment, Settings, Tombstone } from './types';
import { DEFAULT_SETTINGS } from './types';
import { addDays, fmt12, fmtMinutes, hhmmToMin, minToHHMM, nowMinutes, parseLocal, todayISO } from './lib/dates';
import { topUpSeries, type RecurFreq } from './lib/recurrence';
import { anyDone, generatePlan, isFinished, rebuildPlan, segDone, splitEven } from './lib/scheduler';
import { connectCloud, connectSupabase, disconnectCloud, hasCloud, loadLocal, save, type SaveStatus } from './lib/platform';
import { getSupabase, type AuthUser } from './lib/supabase';
import { connectGoogleInbox } from './lib/googleAuth';
import type { InboxSource } from './lib/gmail';
import type { AuthChangeEvent, Session, User as SupabaseUser } from '@supabase/supabase-js';

export interface Toast {
  id: number;
  text: string;
  undo?: () => void;
  action?: string; // what its button says (Undo, unless given)
}

export interface AppState {
  assignments: Assignment[];
  settings: Settings;
  plan?: DailyPlan;
  deleted: Tombstone[]; // recent deletions, so sync can't resurrect them
  settingsAt: number; // when settings last changed (0 = never/unknown)
  today: string;
  now: number; // epoch ms, advanced each minute so the matrix updates live
  user: AuthUser | null; // signed-in account (null = anonymous / local only)
  googleToken: string | null; // short-lived Google access token for Calendar (in-memory only)
  gmailAccounts: InboxSource[]; // connected Gmail inboxes (read-only, in-memory tokens)
  saveStatus: SaveStatus;
  wipe: number; // bumped on account switch to trigger the sign-in screen wipe
  past: Step[]; // what Undo steps back through, oldest first (this session only)
  future: Step[]; // …and what was undone, for Redo
  hoverId: string | null; // assignment the user is hovering (list ↔ matrix cross-highlight)
  toast?: Toast;
}

const uid = () =>
  (globalThis.crypto && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

function sampleAssignments(today: string): Assignment[] {
  const mk = (title: string, type: AssignmentType, est: number, d: number, logged = 0): Assignment => ({
    id: `sample-${uid()}`,
    title,
    type,
    estimatedMinutes: est,
    minutesLogged: logged,
    dueDate: addDays(today, d),
    completed: false,
    createdAt: new Date().toISOString(),
  });
  return [
    mk('Chemistry unit 4 exam', 'exam', 180, 3),
    mk('History essay: causes of WWI', 'project', 360, 4, 60),
    mk('Spanish vocab set 12', 'daily', 20, 0),
    mk('Calculus quiz: derivatives', 'quiz', 30, 1),
    mk('Science fair project', 'project', 600, 12),
    mk('English reading log', 'daily', 25, 6),
    mk('Physics lab report', 'project', 120, 9),
  ];
}

const SAMPLES_DONE = 'eisen.samplesDone';
/** Remember that this device is past the sample-assignment stage (cleared, or signed in). */
export function markSamplesDone() {
  try {
    localStorage.setItem(SAMPLES_DONE, '1');
  } catch {
    /* storage blocked */
  }
}
/**
 * Samples are a one-time demo for someone brand new on this device. Never again once
 * they've been cleared, or when an account (Google or username sync) is signed in —
 * those keep data outside this browser, so "nothing saved here" doesn't mean "new".
 */
function shouldShowSamples(): boolean {
  try {
    if (localStorage.getItem(SAMPLES_DONE) || localStorage.getItem('eisen.sync')) return false;
    for (let i = 0; i < localStorage.length; i++) if (/^sb-.*-auth-token$/.test(localStorage.key(i) ?? '')) return false;
  } catch {
    /* storage blocked — show them */
  }
  return true;
}

const today0 = todayISO();
const saved = loadLocal();

let state: AppState = {
  assignments: saved?.assignments ?? (shouldShowSamples() ? sampleAssignments(today0) : []),
  settings: { ...DEFAULT_SETTINGS, ...(saved?.settings ?? {}) },
  plan: saved?.plan,
  deleted: saved?.deleted ?? [],
  settingsAt: saved?.settingsAt ?? 0,
  today: today0,
  now: Date.now(),
  user: null,
  googleToken: null,
  gmailAccounts: [],
  saveStatus: 'local',
  wipe: 0,
  past: [],
  future: [],
  hoverId: null,
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Keep repeating series tidy: forever-series get their next occurrences, and a
 * repeating event whose day has passed is checked off (it happened) — unless it was
 * touched after that day, e.g. un-checked on purpose. Returns `s` itself when nothing changed.
 */
function withSeries(s: AppState): AppState {
  const now = Date.now();
  let changed = false;
  let assignments = s.assignments.map((a) => {
    if (!a.recurrenceId || a.type !== 'event' || a.completed || a.dueDate >= s.today) return a;
    const dayEnd = parseLocal(a.dueDate).getTime() + 864e5;
    if ((a.updatedAt ?? 0) >= dayEnd) return a;
    changed = true;
    return { ...a, completed: true, completedAt: new Date(dayEnd - 60_000).toISOString(), updatedAt: now };
  });
  const added = topUpSeries(assignments, s.deleted, s.today, now);
  if (added.length) {
    assignments = [...assignments, ...added];
    changed = true;
  }
  return changed ? { ...s, assignments } : s;
}

/**
 * Save a hand-changed block: it's marked edited (so rebuilds keep it), and the plan after
 * it is re-planned around it. A task you put in it by hand joins your "Work on" choices,
 * if you've made some, so the next rebuild doesn't take it straight back out.
 */
function commitBlock(plan: DailyPlan, block: PlanBlock, added?: string) {
  const next: PlanBlock = { ...block, edited: true };
  delete next.full; // the block's size is now whatever it is
  // (Finished work added for extra practice isn't a "Work on" choice — it stays in the block regardless.)
  const a = added ? state.assignments.find((x) => x.id === added) : undefined;
  const picks = a && !isFinished(a) && plan.picks?.length && !plan.picks.includes(a.id) ? [...plan.picks, a.id] : plan.picks;
  set(syncPlan({ ...state, plan: { ...plan, picks, blocks: plan.blocks.map((b) => (b.id === block.id ? next : b)) } }, true));
}

function syncPlan(s: AppState, force = false, since?: number): AppState {
  s = withSeries(s);
  const p = s.plan;
  const fresh = () => ({ ...s, plan: generatePlan(s.assignments, s.settings, s.today, { nowMin: nowMinutes() }) });
  if (!p || p.date !== s.today) return fresh();
  if (p.locked && !force) return s;
  // Same day: keep everything that has already started (and the running block) as is.
  return { ...s, plan: rebuildPlan(p, s.assignments, s.settings, nowMinutes(), since) };
}

const studyMinutes = (p?: DailyPlan) =>
  (p?.blocks ?? []).filter((b) => b.kind === 'study').reduce((t, b) => t + b.segments.reduce((n, x) => n + x.minutes, 0), 0);
export const MAX_BUDGET = 720; // the Scheduler's upper limit (12h)

/**
 * What "Add to budget" can really do right now: rebuild today's plan with the budget
 * raised by the overload, and see how much more study actually lands before the study
 * end time. Raising the budget by more than that would only inflate the number.
 */
export function budgetRoom(s: AppState = state): { overload: number; fits: number } {
  const plan = s.plan;
  const overload = plan?.overloadMinutes ?? 0;
  const budget = s.settings.dailyStudyMinutes;
  const want = Math.min(budget + overload, MAX_BUDGET);
  if (!plan || overload <= 0 || want <= budget) return { overload, fits: 0 };
  const now = studyMinutes(syncPlan(s, true).plan);
  const more = studyMinutes(syncPlan({ ...s, settings: { ...s.settings, dailyStudyMinutes: want } }, true).plan);
  return { overload, fits: Math.max(more - now, 0) };
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = actions.snapshot();
    save(data, (st) => {
      if (st !== state.saveStatus) {
        state = { ...state, saveStatus: st };
        emit();
      }
    });
  }, 400);
}

/** Called after every real (saved) local edit — auto-sync uses it to know there's something to upload. */
let localChangeListener: (() => void) | null = null;
export const onLocalChange = (fn: (() => void) | null) => {
  localChangeListener = fn;
};

const TOMBSTONE_DAYS = 90;
/**
 * Stamp a local edit for sync: changed/new assignments get `updatedAt = now`,
 * removed ones leave a tombstone, and a settings change records `settingsAt`.
 * Unchanged assignments keep their object identity in every action, so a
 * reference check is enough to tell what changed.
 */
function stamp(prev: AppState, next: AppState): AppState {
  const now = Date.now();
  const before = new Map(prev.assignments.map((a) => [a.id, a]));
  const assignments = next.assignments.map((a) => (before.get(a.id) === a ? a : { ...a, updatedAt: now }));
  const ids = new Set(next.assignments.map((a) => a.id));
  const cutoff = now - TOMBSTONE_DAYS * 864e5;
  const deleted = [
    ...next.deleted.filter((t) => t.at > cutoff && !ids.has(t.id)),
    ...prev.assignments.filter((a) => !ids.has(a.id)).map((a) => ({ id: a.id, at: now })),
  ];
  return { ...next, assignments, deleted, settingsAt: prev.settings !== next.settings ? now : next.settingsAt };
}

function set(next: AppState, opts: { persist?: boolean; remote?: boolean } = { persist: true }) {
  if (opts.persist !== false && !opts.remote) {
    next = stamp(state, next);
    const isSample = (a: Assignment) => a.id.startsWith('sample-');
    if (state.assignments.some(isSample) && !next.assignments.some(isSample)) markSamplesDone(); // last sample gone, however it went
  }
  state = next;
  emit();
  if (opts.persist !== false) {
    persist();
    if (!opts.remote) localChangeListener?.();
  }
}

state = syncPlan(state);

let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

type ImportCand = { sourceId: string; title: string; dueDate: string; dueTime?: string; type: AssignmentType; estimatedMinutes: number; importanceBoost?: number; recurrenceId?: string; repeat?: RecurFreq };
const asRepeat = (f?: RecurFreq) => (f && f !== 'none' ? f : undefined);

/** Add imported items as assignments, skipping any whose sourceId is already present. */
function commitImported(cands: ImportCand[], sourceLabel: string, noun: string): number {
  const seen = new Set(state.assignments.map((a) => a.sourceId).filter(Boolean));
  const toAdd: Assignment[] = cands
    .filter((c) => !seen.has(c.sourceId))
    .map((c) => ({
      id: uid(),
      title: c.title,
      dueDate: c.dueDate,
      dueTime: c.dueTime,
      type: c.type,
      estimatedMinutes: c.estimatedMinutes,
      importanceBoost: c.importanceBoost,
      minutesLogged: 0,
      completed: false,
      createdAt: new Date().toISOString(),
      sourceId: c.sourceId,
      recurrenceId: c.recurrenceId,
      repeat: asRepeat(c.repeat),
    }));
  if (!toAdd.length) {
    actions.toast(`Nothing new to import — those ${noun}s are already in your list.`);
    return 0;
  }
  const before = state.assignments;
  set(syncPlan({ ...state, assignments: [...before, ...toAdd] }));
  const what = `${toAdd.length} ${noun}${toAdd.length > 1 ? 's' : ''} from ${sourceLabel}`;
  const step = remember('add', `imported ${what}`, before);
  emitMoment([[{ pet: 'raccoon', n: toAdd.length }]], toAdd.map((a) => a.id));
  actions.toast(`Imported ${what}`, () => travel(step, 'undo'), 6000);
  return toAdd.length;
}

/** Remember what just happened, so it can be undone. */
/** `minutes` more (or fewer) of it checked off in the plan. */
const logged = (a: Assignment, minutes: number): Assignment => ({
  ...a,
  minutesLogged: Math.max(a.minutesLogged + minutes, 0),
  planMinutes: Math.max((a.planMinutes ?? 0) + minutes, 0),
});

function remember(kind: StepKind, label: string, before: Assignment[], only?: string[]): Step {
  const step = makeStep(kind, label, before, state.assignments, only);
  if (step.changes.length) set({ ...state, past: [...state.past, step].slice(-MAX_STEPS), future: [] }, { persist: false });
  return step;
}
/** Take a step back or forward; false if there was nothing left of it to change. */
function travel(step: Step, way: 'undo' | 'redo'): boolean {
  const [past, future] = [state.past.filter((x) => x.key !== step.key), state.future.filter((x) => x.key !== step.key)];
  const res = applyStep(state.assignments, step, way);
  if (!res.ids.length) {
    set({ ...state, past, future }, { persist: false });
    return false;
  }
  (way === 'undo' ? future : past).push(res.step);
  set(syncPlan({ ...state, assignments: res.list, past, future, toast: undefined }, !!state.plan?.locked));
  const n = res.ids.length;
  // Something came back (the ghost's), or went away again (the frog's).
  if (way === 'undo' ? step.kind === 'delete' || step.kind === 'complete' : step.kind === 'add') emitMoment([[{ pet: 'ghost', n }]], res.ids);
  else if (way === 'undo' ? step.kind === 'add' : step.kind === 'delete') emitMoment([[{ pet: 'frog', n }]], res.ids);
  return true;
}

export const actions = {
  /** Undo the last add, delete or check-off. */
  undo() {
    for (let step = state.past.at(-1); step; step = state.past.at(-1))
      if (travel(step, 'undo')) return actions.toast(`Undone: ${step.label}`, () => actions.redo(), 5000, 'Redo');
    actions.toast('Nothing to undo');
  },
  redo() {
    for (let step = state.future.at(-1); step; step = state.future.at(-1)) if (travel(step, 'redo')) return actions.toast(`Redone: ${step.label}`, () => actions.undo());
  },
  toast(text: string, undo?: () => void, ms = 4000, action?: string) {
    clearTimeout(toastTimer);
    const t = { id: ++toastSeq, text, undo, action };
    set({ ...state, toast: t }, { persist: false });
    toastTimer = setTimeout(() => {
      if (state.toast?.id === t.id) set({ ...state, toast: undefined }, { persist: false });
    }, ms);
  },
  dismissToast() {
    set({ ...state, toast: undefined }, { persist: false });
  },
  /** Cross-highlight: which assignment is hovered (list ↔ matrix). Not persisted. */
  hover(id: string | null) {
    if (state.hoverId === id) return;
    set({ ...state, hoverId: id }, { persist: false });
  },
  add(input: { title: string; dueDate: string; dueTime?: string; type: AssignmentType; estimatedMinutes: number; importanceBoost?: number }) {
    const at = Date.now();
    const a: Assignment = { id: uid(), ...input, minutesLogged: 0, completed: false, createdAt: new Date(at).toISOString(), shapedAt: at };
    const before = state.assignments;
    set(syncPlan({ ...state, assignments: [...before, a] }));
    remember('add', `added “${a.title}”`, before);
    emitMoment([[{ pet: 'fox' }]], [a.id]);
  },
  /** Add several assignments at once (e.g. the occurrences of a recurring entry). */
  addMany(inputs: Array<{ title: string; dueDate: string; dueTime?: string; type: AssignmentType; estimatedMinutes: number; importanceBoost?: number; recurrenceId?: string; repeat?: RecurFreq }>) {
    if (!inputs.length) return;
    const at = Date.now();
    const now = new Date(at).toISOString();
    const toAdd: Assignment[] = inputs.map((i) => ({ id: uid(), ...i, repeat: asRepeat(i.repeat), minutesLogged: 0, completed: false, createdAt: now, shapedAt: at }));
    const before = state.assignments;
    set(syncPlan({ ...state, assignments: [...before, ...toAdd] }));
    remember('add', `added “${toAdd[0].title}”${toAdd[0].recurrenceId ? ' (repeating)' : ''}`, before);
    // A repeating one is the duck's (a series without an end counts as a few).
    const repeats = toAdd.some((a) => a.recurrenceId);
    emitMoment([...(repeats ? [[{ pet: 'duck' as const, n: toAdd.some((a) => a.repeat) ? 4 : toAdd.length }]] : []), [{ pet: 'fox' }]], toAdd.map((a) => a.id));
  },
  /** Delete every occurrence sharing a recurrenceId (with undo). */
  removeSeries(recurrenceId: string) {
    const members = state.assignments.filter((a) => a.recurrenceId === recurrenceId);
    if (!members.length) return;
    const before = state.assignments;
    set(syncPlan({ ...state, assignments: before.filter((a) => a.recurrenceId !== recurrenceId) }, !!state.plan?.locked));
    const step = remember('delete', `deleted ${members.length} of “${members[0].title}”`, before);
    emitMoment([[{ pet: 'frog', n: members.length }]], members.map((a) => a.id));
    actions.toast(`Deleted ${members.length} occurrences`, () => travel(step, 'undo'), 6000);
  },
  /** End a forever series after occurrence `id`: no new ones, and the open ones after it go (with undo). */
  stopRepeating(id: string) {
    const at = state.assignments.find((a) => a.id === id);
    if (!at?.recurrenceId) return;
    const rid = at.recurrenceId;
    const before = state.assignments;
    const later = (a: Assignment) => a.recurrenceId === rid && a.dueDate > at.dueDate && !a.completed;
    const assignments = before
      .filter((a) => !later(a))
      .map((a) => {
        if (a.recurrenceId !== rid || !a.repeat) return a;
        const { repeat: _r, ...rest } = a;
        return rest;
      });
    const gone = before.length - assignments.length;
    set(syncPlan({ ...state, assignments }, !!state.plan?.locked));
    const step = remember('delete', `stopped “${at.title}” repeating`, before);
    if (gone) emitMoment([[{ pet: 'frog', n: gone }]], before.filter(later).map((a) => a.id));
    actions.toast(`“${at.title}” won’t repeat after ${parseLocal(at.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${gone ? ` (${gone} later removed)` : ''}`, () => travel(step, 'undo'), 6000);
  },
  update(id: string, patch: Partial<Assignment>) {
    const was = state.assignments.find((a) => a.id === id);
    // (Changing what kind of work it is, or when it's due, or how much it matters, starts its clock again: see lib/milestones.)
    const reshaped = !!was && (['type', 'dueDate', 'dueTime', 'importanceBoost'] as const).some((k) => k in patch && patch[k] !== was[k]);
    const assignments = state.assignments.map((a) => (a.id === id ? { ...a, ...patch, ...(reshaped && { shapedAt: Date.now() }) } : a));
    set(syncPlan({ ...state, settings: reshaped ? blot(state.settings, was, Date.now()) : state.settings, assignments }));
    if (was && patch.dueDate && patch.dueDate !== was.dueDate) emitMoment([[{ pet: 'cat' }]], [id]);
  },
  remove(id: string) {
    const before = state.assignments;
    const removed = before.find((a) => a.id === id);
    if (!removed) return;
    set(syncPlan({ ...state, settings: blot(state.settings, removed, Date.now()), assignments: before.filter((a) => a.id !== id) }, !!state.plan?.locked));
    const step = remember('delete', `deleted “${removed.title}”`, before);
    emitMoment([[{ pet: 'frog' }]], [id]);
    actions.toast(`Deleted “${removed.title}”`, () => travel(step, 'undo'), 6000);
  },
  toggleComplete(id: string) {
    const before = state;
    const assignments = state.assignments.map((a) =>
      a.id === id ? { ...a, completed: !a.completed, completedAt: !a.completed ? new Date().toISOString() : undefined } : a,
    );
    set(syncPlan({ ...state, assignments }, !!state.plan?.locked));
    const a = before.assignments.find((x) => x.id === id);
    if (a) remember(a.completed ? 'reopen' : 'complete', `${a.completed ? 'reopened' : 'completed'} “${a.title}”`, before.assignments, [id]);
    emitMoment(finishStars(before, state, id, Date.now()), [id]);
  },
  toggleBlock(blockId: string) {
    const before = state;
    const plan = state.plan;
    if (!plan) return;
    const block = plan.blocks.find((b) => b.id === blockId);
    if (!block || block.kind !== 'study') return;
    // (Only the parts that change count: checking off a block with some of it already done doesn't log those twice.)
    const assignments = state.assignments.map((a) => {
      const seg = block.segments.filter((s) => s.assignmentId === a.id && segDone(block, s) === block.done).reduce((t, s) => t + s.minutes, 0);
      return seg ? logged(a, block.done ? -seg : seg) : a;
    });
    const blocks = plan.blocks.map((b) => (b.id === blockId ? { ...b, done: !b.done, segments: b.segments.map((x) => ({ ...x, done: !b.done })) } : b));
    const locked = blocks.some(anyDone);
    set({ ...state, assignments, plan: { ...plan, blocks, locked } });
    emitMoment(blockStars(before, state, blockId));
  },
  /** Check off (or un-check) one task inside a plan block; the block is done once all of them are. */
  toggleSegment(blockId: string, index: number) {
    const before = state;
    const plan = state.plan;
    const block = plan?.blocks.find((b) => b.id === blockId);
    if (!plan || !block || block.kind !== 'study' || !block.segments[index]) return;
    const segments = block.segments.map((x) => ({ ...x, done: segDone(block, x) }));
    const seg = segments[index];
    seg.done = !seg.done;
    const sign = seg.done ? 1 : -1;
    const assignments = state.assignments.map((a) => (a.id === seg.assignmentId ? logged(a, sign * seg.minutes) : a));
    const next: PlanBlock = { ...block, segments, done: segments.every((x) => x.done) };
    const blocks = plan.blocks.map((b) => (b.id === blockId ? next : b));
    set({ ...state, assignments, plan: { ...plan, blocks, locked: blocks.some(anyDone) } });
    emitMoment([...blockStars(before, state, blockId), ...partStars(before, state, blockId)]);
  },
  /**
   * Change what a plan block works on: part `index` of the block becomes `assignmentId`
   * (same minutes). The block is kept as edited through later rebuilds; the blocks after
   * it are re-planned around the change. Undo puts the plan back.
   */
  editBlock(blockId: string, index: number, assignmentId: string) {
    const plan = state.plan;
    const block = plan?.blocks.find((b) => b.id === blockId);
    if (!plan || !block || block.kind !== 'study' || block.done || !block.segments[index]) return;
    if (block.segments[index].assignmentId === assignmentId || segDone(block, block.segments[index])) return; // checked-off work stays
    const segments: PlanSegment[] = [];
    block.segments.forEach((x, i) => {
      const id = i === index ? assignmentId : x.assignmentId;
      const done = segDone(block, x);
      const same = segments.find((y) => y.assignmentId === id && !!y.done === done); // the same task twice → one longer part
      if (same) same.minutes += x.minutes;
      else segments.push({ assignmentId: id, minutes: x.minutes, ...(done && { done }) });
    });
    const before = plan;
    commitBlock(plan, { ...block, segments }, assignmentId);
    const title = state.assignments.find((a) => a.id === assignmentId)?.title ?? 'that';
    actions.toast(`${fmt12(block.start)} block: now ${title}`, () => set({ ...state, plan: before }));
  },
  /**
   * Add another task to a plan block without moving it: the block keeps its time slot and
   * its unchecked time is split evenly between its unchecked tasks and the new one.
   */
  addToBlock(blockId: string, assignmentId: string) {
    const plan = state.plan;
    const block = plan?.blocks.find((b) => b.id === blockId);
    if (!plan || !block || block.kind !== 'study' || block.done) return;
    const done = block.segments.filter((x) => segDone(block, x)).map((x) => ({ ...x, done: true }));
    const open = block.segments.filter((x) => !segDone(block, x));
    if (open.some((x) => x.assignmentId === assignmentId)) return;
    const ids = [...open.map((x) => x.assignmentId), assignmentId];
    const total = open.reduce((t, x) => t + x.minutes, 0);
    if (total < ids.length * 5) {
      actions.toast(`Not enough time left in the ${fmt12(block.start)} block to add another task.`);
      return;
    }
    const mins = splitEven(total, ids.length);
    const segments: PlanSegment[] = [...done, ...ids.map((id, i) => ({ assignmentId: id, minutes: mins[i] }))];
    const before = plan;
    commitBlock(plan, { ...block, segments }, assignmentId);
    const title = state.assignments.find((a) => a.id === assignmentId)?.title ?? 'That task';
    actions.toast(`${title} added to the ${fmt12(block.start)} block — ${mins[mins.length - 1]}m`, () => set({ ...state, plan: before }));
  },
  /** Take an unchecked task out of a block; its time goes to the block's other unchecked tasks. */
  removeFromBlock(blockId: string, index: number) {
    const plan = state.plan;
    const block = plan?.blocks.find((b) => b.id === blockId);
    const seg = block?.segments[index];
    if (!plan || !block || !seg || block.kind !== 'study' || block.segments.length < 2 || segDone(block, seg)) return;
    const rest = block.segments.filter((_, i) => i !== index).map((x) => ({ ...x, ...(segDone(block, x) && { done: true }) }));
    const open = rest.filter((x) => !x.done);
    if (open.length) {
      // Same time slot: share the freed minutes out among what's left.
      const mins = splitEven(open.reduce((t, x) => t + x.minutes, 0) + seg.minutes, open.length);
      open.forEach((x, i) => (x.minutes = mins[i]));
    }
    const s = hhmmToMin(block.start);
    const end = open.length ? block.end : minToHHMM(s + rest.reduce((t, x) => t + x.minutes, 0)); // only checked-off work left → it ends there
    const before = plan;
    commitBlock(plan, { ...block, segments: rest, end });
    const title = state.assignments.find((a) => a.id === seg.assignmentId)?.title ?? 'That task';
    actions.toast(`${title} taken out of the ${fmt12(block.start)} block`, () => set({ ...state, plan: before }));
  },
  /**
   * Set one break's length by hand (0 = no break). It's kept with the block before it, so it
   * survives rebuilds; everything after it moves to fit. Undo puts the plan back.
   */
  setBreak(breakId: string, minutes: number) {
    const plan = state.plan;
    const i = plan?.blocks.findIndex((b) => b.id === breakId) ?? -1;
    const before = i > 0 ? plan!.blocks[i - 1] : undefined;
    if (!plan || plan.blocks[i]?.kind !== 'break' || before?.kind !== 'study') return;
    const m = Math.min(Math.max(Math.round(minutes), 0), 120);
    const brk = plan.blocks[i];
    const s = hhmmToMin(brk.start);
    const now = nowMinutes();
    if (hhmmToMin(brk.end) <= now && s < now) return; // already over
    const was = plan;
    const blocks = plan.blocks.map((b, j) => (j === i - 1 ? { ...b, breakAfter: m } : b));
    set(syncPlan({ ...state, plan: { ...plan, blocks } }, true));
    const label = m === 0 ? 'No break' : `${m}m break`;
    actions.toast(`${label} after the ${fmt12(before.start)} block — the rest of the plan moved to fit`, () => set({ ...state, plan: was }));
  },
  regenerate() {
    // A fresh plan: hand edits (and hand-set breaks) on blocks that haven't started yet are let go.
    const nowMin = nowMinutes();
    const plan = state.plan && {
      ...state.plan,
      blocks: state.plan.blocks.map((b) =>
        (b.edited || b.breakAfter !== undefined) && hhmmToMin(b.start) > nowMin ? { ...b, edited: undefined, breakAfter: undefined } : b,
      ),
    };
    set(syncPlan({ ...state, plan }, true));
    emitMoment([[{ pet: 'axolotl' }]]);
    actions.toast('Plan regenerated');
  },
  setSettings(patch: Partial<Settings>) {
    // A start time moved to a time already past: you began then, so plan from it
    // (the block running now has already used some of its time).
    const st = patch.studyStartTime;
    const since = st && st !== state.settings.studyStartTime && hhmmToMin(st) < nowMinutes() ? hhmmToMin(st) : undefined;
    const recolored = !!patch.theme && patch.theme !== state.settings.theme;
    set(syncPlan({ ...state, settings: { ...state.settings, ...patch } }, !!state.plan?.locked, since));
    if (recolored) emitMoment(THEME_STARS);
  },
  /** The kitsune grew a tail: remember it. (Not through setSettings, which would rebuild today's plan.) */
  setPetTails(petTails: number) {
    set({ ...state, settings: { ...state.settings, petTails } });
  },
  /** Count any newly settled work toward the creatures' new looks (see lib/milestones), and say when one's reached. */
  settleMilestones() {
    // This season's days toward its coat: earned, it goes straight on (they can always change back in the pet guide).
    const season = settleSeason(state, Date.now());
    if (season) {
      const { earned, ...rest } = season;
      set({ ...state, settings: { ...state.settings, ...rest, ...(earned && { petCoat: earned }) } });
      if (earned)
        actions.toast(
          `✦ You earned this ${earned}: the ${COATS[earned].name}, and ${outfitName(earned)} to keep! Your pets have the coat on now. Pick their hat and colors any time in the pet guide (G).`,
          undefined,
          9000,
        );
    }
    const got = settle(state, Date.now());
    if (!got) return;
    const { reached, ...rest } = got;
    // Just earned: it puts it straight on (it can always go back to its own in Settings).
    const petLooks = { ...state.settings.petLooks };
    for (const pet of reached) if (LOOKS[pet]) petLooks[pet] = LOOKS[pet]!.id;
    set({ ...state, settings: { ...state.settings, ...rest, ...(reached.length && { petLooks }) } }); // (not through setSettings, which would rebuild today's plan)
    const names = reached.flatMap((pet) => LOOKS[pet]?.name ?? []);
    if (names.length) actions.toast(`✦ New look unlocked: the ${names.join(' and the ')}! Change looks any time in the pet guide (G).`, undefined, 8000);
  },
  /** You're here today: it counts toward the daily streak (once a day, and only while the app is actually in front of you). */
  markVisit() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const visits = visit(state.settings.visits, todayISO());
    if (visits === state.settings.visits) return;
    set({ ...state, settings: { ...state.settings, visits } }); // (not through setSettings, which would rebuild today's plan)
    actions.settleMilestones();
  },
  /** Their hat: this season's (null), none, or one you've earned (to wear any time of year). */
  setPetHat(hat: import('./lib/petArt').Season | 'none' | null) {
    const { petHat: _was, ...rest } = state.settings;
    if (hat === null) return set({ ...state, settings: rest });
    if (hat !== 'none' && !rest.petCoats?.includes(hat)) return; // (not one of theirs yet)
    set({ ...state, settings: { ...rest, petHat: hat } });
  },
  /** Put all the pets in one of the seasonal coats you've earned (or, with none, back in their own colors). */
  setPetCoat(coat: import('./lib/petArt').Season | null) {
    const { petCoat: _was, ...rest } = state.settings;
    set({ ...state, settings: coat && rest.petCoats?.includes(coat) ? { ...rest, petCoat: coat } : rest });
  },
  /** Dress a pet in one of its looks (or, with none, back in its own). */
  setPetLook(pet: PetKind, look: string | null) {
    const { [pet]: _was, ...rest } = state.settings.petLooks ?? {};
    set({ ...state, settings: { ...state.settings, petLooks: look ? { ...rest, [pet]: look } : rest } });
  },
  /** The wendigo ate one: it stays that much bigger for the rest of the day. */
  addPetMeal(id: string) {
    const { petMeals: was } = state.settings;
    const ids = was?.day === state.today ? was.ids : [];
    if (!ids.includes(id)) set({ ...state, settings: { ...state.settings, petMeals: { day: state.today, ids: [...ids, id] } } });
  },
  /** "Add to budget": raise today's budget by just the overload time that fits before the end time. */
  addOverloadToBudget() {
    const { overload, fits } = budgetRoom();
    const end = state.settings.studyEndTime || '23:00';
    const endLabel = fmt12(end);
    if (fits <= 0) {
      actions.toast(`No room left before your study end time (${endLabel}). Move the end time later to fit more.`);
      return;
    }
    const before = state.settings.dailyStudyMinutes;
    actions.setSettings({ dailyStudyMinutes: Math.min(before + fits, MAX_BUDGET) });
    const rest = overload - fits;
    actions.toast(
      `Added ${fmtMinutes(fits)} to today's plan${rest > 0 ? ` — the other ${fmtMinutes(rest)} doesn't fit before ${endLabel}` : ''}`,
      () => actions.setSettings({ dailyStudyMinutes: before }),
      rest > 0 ? 6000 : 4000,
    );
  },
  /** Choose which assignments today's plan works on (empty/undefined = pick by priority). */
  setPicks(picks?: string[]) {
    const plan = state.plan;
    if (!plan) return;
    set(syncPlan({ ...state, plan: { ...plan, picks: picks?.length ? picks : undefined } }, true));
  },
  setToday(iso: string) {
    if (iso !== state.today) set(syncPlan({ ...state, today: iso }));
  },
  /** Advance the live clock (and roll the day over if needed). Not persisted. */
  tick() {
    const now = Date.now();
    const iso = todayISO();
    if (iso !== state.today) {
      // Day rolled over: refresh `today` and regenerate the plan as usual. Saved only if
      // repeating series changed (new occurrences, past events checked off).
      const next = syncPlan({ ...state, today: iso, now });
      set(next, { persist: next.assignments !== state.assignments });
    } else {
      set({ ...state, now }, { persist: false });
    }
    actions.settleMilestones();
  },
  clearSamples() {
    markSamplesDone();
    set(syncPlan({ ...state, assignments: state.assignments.filter((a) => !a.id.startsWith('sample-')) }, !!state.plan?.locked));
    const real = (x: Step) => x.changes.some((c) => !c.id.startsWith('sample-'));
    set({ ...state, past: state.past.filter(real), future: state.future.filter(real) }, { persist: false });
  },
  clearAll() {
    markSamplesDone();
    set(syncPlan({ ...state, assignments: [], plan: undefined, past: [], future: [] }));
  },
  replaceAll(data: PersistedState) {
    set(syncPlan({ ...state, assignments: data.assignments, settings: { ...DEFAULT_SETTINGS, ...data.settings }, plan: data.plan, past: [], future: [] }));
  },
  /** Take in data that arrived from another device (saved here, but not echoed back up). */
  applyRemote(data: PersistedState) {
    set(
      syncPlan({
        ...state,
        assignments: data.assignments,
        settings: { ...DEFAULT_SETTINGS, ...data.settings },
        plan: data.plan,
        deleted: data.deleted ?? [],
        settingsAt: data.settingsAt ?? 0,
      }),
      { remote: true },
    );
  },
  snapshot(): PersistedState {
    return { schemaVersion: 1, assignments: state.assignments, settings: state.settings, plan: state.plan, deleted: state.deleted, settingsAt: state.settingsAt };
  },
  /**
   * Redirect to Google to sign in. Requests the Calendar read scope too, so the
   * same sign-in yields a token we can use to import events. The session (and the
   * Google access token) return via the URL on the way back.
   */
  async signInGoogle() {
    const sb = getSupabase();
    if (!sb) return;
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: 'https://www.googleapis.com/auth/calendar.readonly',
      },
    });
    if (error) actions.toast(`Sign-in failed: ${error.message}`);
  },
  /** Re-run Google auth to (re)obtain a Calendar token, then reopen the import dialog. */
  async connectCalendar() {
    try {
      sessionStorage.setItem('eisen.openImport', '1');
    } catch {
      /* ignore */
    }
    await actions.signInGoogle();
  },
  /** Connect (or reconnect) a Google inbox via a popup; adds it to the source list. */
  async connectGmailInbox(): Promise<{ ok: boolean; email?: string; error?: string }> {
    try {
      const { email, token } = await connectGoogleInbox();
      const rest = state.gmailAccounts.filter((a) => a.email !== email);
      set({ ...state, gmailAccounts: [...rest, { email, token }] }, { persist: false });
      return { ok: true, email };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not connect that inbox.' };
    }
  },
  /** Forget a connected inbox (does not revoke the Google grant). */
  removeGmailAccount(email: string) {
    set({ ...state, gmailAccounts: state.gmailAccounts.filter((a) => a.email !== email) }, { persist: false });
  },
  /** Add selected calendar events as assignments, skipping any already imported. */
  importCalendar(cands: ImportCand[]) {
    return commitImported(cands, 'Google Calendar', 'event');
  },
  /** Add selected emails as assignments, skipping any already imported. */
  importEmails(cands: ImportCand[]) {
    return commitImported(cands, 'Gmail', 'email');
  },
  /** Add assignments pasted from Google Classroom, skipping any already imported. */
  importPasted(cands: ImportCand[]) {
    return commitImported(cands, 'Classroom', 'assignment');
  },
  /** Email magic-link sign-in — a no-setup way to test accounts before Google is wired. */
  async signInEmail(email: string): Promise<{ ok: boolean; error?: string }> {
    const sb = getSupabase();
    if (!sb) return { ok: false, error: 'Supabase is not configured' };
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
    return error ? { ok: false, error: error.message } : { ok: true };
  },
  async signOut() {
    const sb = getSupabase();
    if (!sb) return;
    await sb.auth.signOut(); // fires onAuthStateChange → handleSignedOut
  },
};

const toAuthUser = (u: SupabaseUser): AuthUser => ({
  id: u.id,
  email: u.email ?? null,
  name: (u.user_metadata?.full_name as string) ?? (u.user_metadata?.name as string) ?? null,
});

/** Load the signed-in user's private row; seed it from local data on first sign-in. */
async function handleSignedIn(user: AuthUser) {
  // Already synced as this user — ignore token refreshes to avoid clobbering edits.
  if (state.user?.id === user.id && hasCloud()) return;
  const res = await connectSupabase(user.id);
  if (!res) {
    set({ ...state, user, saveStatus: 'error' }, { persist: false });
    actions.toast(`Signed in as ${user.email ?? 'your account'}, but syncing failed — check the database setup.`, undefined, 6000);
    return;
  }
  actions.toast(`Signed in as ${user.email ?? user.name ?? 'your account'}`);
  if (res.remote) {
    // Their account already has data — it becomes the source of truth.
    set(
      syncPlan({
        ...state,
        assignments: res.remote.assignments,
        settings: { ...DEFAULT_SETTINGS, ...res.remote.settings },
        plan: res.remote.plan,
        deleted: res.remote.deleted ?? [],
        settingsAt: res.remote.settingsAt ?? 0,
        user,
        saveStatus: 'cloud',
        past: [], // (someone else's data now: nothing of the old to undo)
        future: [],
        wipe: state.wipe + 1,
      }),
      { persist: false },
    );
  } else {
    // First sign-in: push whatever they have locally up into their new account.
    set({ ...state, user, saveStatus: 'cloud', past: [], future: [], wipe: state.wipe + 1 });
  }
}

function handleSignedOut() {
  // Only animate if we're actually leaving a signed-in session — the initial
  // "no session" event on load must not trigger a wipe.
  const wasSignedIn = state.user != null;
  disconnectCloud();
  // The initial "no session" event on load: we're already showing local data
  // (or a brand-new user's samples), so leave it alone — reloading here would
  // wipe the samples since nothing is saved yet.
  if (!wasSignedIn) {
    if (state.saveStatus !== 'local') set({ ...state, saveStatus: 'local', gmailAccounts: [] }, { persist: false });
    return;
  }
  const local = loadLocal();
  set(
    syncPlan({
      ...state,
      user: null,
      assignments: local?.assignments ?? [],
      settings: { ...DEFAULT_SETTINGS, ...(local?.settings ?? {}) },
      plan: local?.plan,
      deleted: local?.deleted ?? [],
      settingsAt: local?.settingsAt ?? 0,
      saveStatus: 'local',
      gmailAccounts: [],
      past: [],
      future: [],
      wipe: wasSignedIn ? state.wipe + 1 : state.wipe,
    }),
    { persist: false },
  );
}

export const getState = () => state;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

/**
 * Wire up persistence beyond localStorage:
 *  - Inside a published Claude artifact: the artifact's per-viewer store.
 *  - On a web deploy with Supabase configured: Google / email accounts, with
 *    each user's data isolated server-side (see supabase/schema.sql).
 * Falls back to local-only when neither is available.
 */
export async function initAuth() {
  // 1) Claude artifact per-viewer store, if we're running inside one.
  const res = await connectCloud();
  if (res) {
    if (res.remote) {
      state = syncPlan({
        ...state,
        assignments: res.remote.assignments,
        settings: { ...DEFAULT_SETTINGS, ...res.remote.settings },
        plan: res.remote.plan,
        deleted: res.remote.deleted ?? [],
        settingsAt: res.remote.settingsAt ?? 0,
        saveStatus: 'cloud',
      });
      emit();
    } else {
      persist();
    }
    return; // claude store wins; don't also attach Supabase
  }

  // 2) Supabase accounts, if configured for this build.
  const sb = getSupabase();
  if (!sb) return;
  sb.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
    // Google access token (for Calendar) is only present right after an OAuth
    // sign-in; keep it in memory so an import can use it this session.
    if (session?.provider_token) state = { ...state, googleToken: session.provider_token };
    if (session?.user) void handleSignedIn(toAuthUser(session.user));
    else {
      state = { ...state, googleToken: null };
      handleSignedOut();
    }
  });
}

/** @deprecated use initAuth */
export const initCloud = initAuth;
