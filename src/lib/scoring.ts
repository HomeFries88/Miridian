import type { Assignment, AssignmentType, Quadrant, Scores, Settings } from '../types';
import { daysBetween, daysUntilDue } from './dates';
import { THEMES, DEFAULT_THEME } from './themes';

export const TYPE_META: Record<AssignmentType, { label: string; short: string; weight: number }> = {
  daily: { label: 'Daily Grade / Homework', short: 'DAILY', weight: 2 },
  quiz: { label: 'Quiz', short: 'QUIZ', weight: 4 },
  project: { label: 'Major Project / Essay', short: 'PROJECT', weight: 7 },
  exam: { label: 'Test / Exam', short: 'EXAM', weight: 8 },
  task: { label: 'Task (no work)', short: 'TASK', weight: 3 },
  event: { label: 'Event (blocks time)', short: 'EVENT', weight: 3 },
};

export const QUADRANT_META: Record<Quadrant, { label: string }> = {
  do: { label: 'DO NOW' },
  plan: { label: 'PLAN' },
  quick: { label: 'QUICK WINS' },
  later: { label: 'LATER' },
};

export const IMPORTANT_THRESHOLD = 5;
export const URGENT_DAYS = 2;
/** Where the lines between the quadrants are: urgent within `days`, important from `at` up. */
export interface Lines {
  days: number;
  at: number;
}
export const LINES: Lines = { days: URGENT_DAYS, at: IMPORTANT_THRESHOLD };
/** …and where you've put them. */
export const linesOf = (s: Pick<Settings, 'matrixUrgentDays' | 'matrixImportantAt'>): Lines => ({ days: s.matrixUrgentDays ?? URGENT_DAYS, at: s.matrixImportantAt ?? IMPORTANT_THRESHOLD });
const TAU = 3; // urgency time constant, days
const IMPORTANCE_CLIMB = 2; // how much importance can rise as a deadline approaches (matrix only)

/** Manual importance nudge applied on top of the type/size base, for any assignment. */
export const IMPORTANCE_LEVELS: { label: string; boost: number }[] = [
  { label: 'Low', boost: -2 },
  { label: 'Normal', boost: 0 },
  { label: 'High', boost: 2 },
  { label: 'Critical', boost: 4 },
];

export const remainingMinutes = (a: Assignment) => Math.max(a.estimatedMinutes - a.minutesLogged, 0);

/**
 * Base importance from type + size, then a manual `boost` the user can set per
 * item (so a 0-minute task like a note check can be marked more important than
 * another). Clamped to the 0–10 scale.
 */
export function importance(type: AssignmentType, estimatedMinutes: number, boost = 0): number {
  const base = TYPE_META[type].weight + (2 * Math.min(Math.max(estimatedMinutes, 0), 300)) / 300;
  return Math.min(Math.max(base + boost, 0), 10);
}

export function urgency(d: number, remaining: number, dailyStudyMinutes: number): number {
  if (d < 0) return 10;
  const s = Math.max(d - remaining / Math.max(dailyStudyMinutes, 1), 0);
  return 10 * Math.exp(-s / TAU);
}

export function quadrantOf(I: number, d: number, lines: Lines = LINES): Quadrant {
  const imp = I >= lines.at;
  const urg = d <= lines.days;
  if (imp && urg) return 'do';
  if (imp) return 'plan';
  if (urg) return 'quick';
  return 'later';
}

export function score(a: Assignment, today: string, dailyStudyMinutes: number, nowMs?: number, lines: Lines = LINES): Scores {
  const d = daysBetween(today, a.dueDate);
  // Continuous time-to-due (ticks down hourly) when a clock is supplied; otherwise fall
  // back to whole calendar days so callers without a clock behave as before. Honors an
  // optional per-task due time.
  const dd = nowMs == null ? d : daysUntilDue(a.dueDate, nowMs, a.dueTime);
  const remaining = remainingMinutes(a);
  const I = importance(a.type, a.estimatedMinutes, a.importanceBoost ?? 0);
  const U = urgency(dd, remaining, dailyStudyMinutes);
  const P = 0.5 * I + 0.5 * U;
  // On the matrix, let importance climb toward a cap as the deadline nears (driven by
  // urgency), so a task drifts up-and-left into "do now" — but the climb is a fixed
  // additive amount, so a daily (low base) never reaches a test's height.
  const Ieff = Math.min(I + IMPORTANCE_CLIMB * (U / 10), 10);
  return { d, dd, remaining, I, Ieff, U, P, quadrant: quadrantOf(I, dd, lines), overdue: dd < 0 };
}

const hexToRgb = (h: string): [number, number, number] => {
  const x = h.replace('#', '');
  const n = x.length === 3 ? x.replace(/(.)/g, '$1$1') : x;
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
};
const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const toHex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const WHITE: [number, number, number] = [255, 255, 255];

/**
 * Node fill, keyed on priority P (0→10): cross-fades from a DARK scheme color
 * (low priority — unimportant / not due for a while) to a LIGHT one (urgent,
 * almost due). The dark anchor sits below the --space panel so it reads as a
 * dark dot; the light anchor is pushed toward white so the brightening is
 * obvious. Follows whichever theme is active.
 */
export function priorityColor(P: number, themeId: string = DEFAULT_THEME): string {
  const t = Math.min(Math.max(P / 10, 0), 1);
  const th = THEMES.find((x) => x.id === themeId) ?? THEMES[0];
  if (th.mode === 'light') {
    // The other way round on a light theme: a pale dot that deepens as the work gets urgent.
    const pale = mix(hexToRgb(th.vars['--space']), hexToRgb(th.vars['--cerulean']), 0.45);
    const deep = mix(hexToRgb(th.vars['--sky']), hexToRgb(th.vars['--white']), 0.35);
    return toHex(mix(pale, deep, t));
  }
  const dark = mix(hexToRgb(th.vars['--ink']), hexToRgb(th.vars['--space']), 0.25);
  const light = mix(hexToRgb(th.vars['--sky']), WHITE, 0.5);
  return toHex(mix(dark, light, t));
}

/** A color for each type of work (the Matrix's "by type"), readable on every dark or every light theme. */
export const TYPE_COLORS: Record<'dark' | 'light', Record<AssignmentType, string>> = {
  dark: { exam: '#ff9166', project: '#c9a0ff', quiz: '#ffd84d', daily: '#62c9ff', task: '#7be3a0', event: '#ff9fd0' },
  light: { exam: '#b23c0a', project: '#6f35bd', quiz: '#7d5a00', daily: '#0f5f9e', task: '#1a6b3c', event: '#a82770' },
};
export const typeColor = (type: AssignmentType, themeId: string): string => TYPE_COLORS[THEMES.find((t) => t.id === themeId)?.mode ?? 'dark'][type];

/** How far along the Matrix's time axis (0 to `max`) a day sits. 'soon' gives the next few days more room and the later ones less. */
export const alongAxis = (d: number, max: number, scale: 'even' | 'soon' = 'even') => (scale === 'soon' ? Math.sqrt(Math.max(d, 0) * max) : d);
/** …and back: the day at that place. */
export const dayAt = (u: number, max: number, scale: 'even' | 'soon' = 'even') => (scale === 'soon' ? (u * u) / max : u);

/** Node radius: 5px at ≤30 min → 12px at ≥300 min. */
export function nodeRadius(estimatedMinutes: number): number {
  const t = (Math.min(Math.max(estimatedMinutes, 30), 300) - 30) / 270;
  return 5 + 7 * t;
}
