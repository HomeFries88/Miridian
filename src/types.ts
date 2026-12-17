export type AssignmentType = 'daily' | 'quiz' | 'project' | 'exam' | 'task' | 'event';

export interface Assignment {
  id: string;
  title: string;
  dueDate: string; // 'YYYY-MM-DD', local date
  dueTime?: string; // optional 'HH:mm' deadline time; absent = end of the due day
  type: AssignmentType;
  estimatedMinutes: number; // 0 for tasks (no work); the event length for events
  importanceBoost?: number; // manual importance nudge added to the type/size base (default 0)
  minutesLogged: number;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  sourceId?: string; // e.g. 'gcal:<eventId>' — set for imported items, used to avoid duplicates
  recurrenceId?: string; // shared by all occurrences created from one recurring entry
  repeat?: 'daily' | 'weekly' | 'weekdays' | 'biweekly'; // set on a series that repeats forever (new occurrences keep coming)
  updatedAt?: number; // epoch ms of the last change (set by the store) — newest wins when syncing
  /** Epoch ms its type, due date or importance last changed (from when it was added; unset: its createdAt). See lib/milestones. */
  shapedAt?: number;
  /** Minutes of it checked off in the daily plan (unlike minutesLogged, which can also be typed in by hand). See lib/milestones. */
  planMinutes?: number;
}
/** A creature's progress toward its new look: what has counted ([assignment id, or a day's key; the day; points]), and the day it was reached. */
export interface PetProgress {
  got: [string, string, number?][];
  at?: string;
  /** The clean-record way (for the creatures that have one): the days that counted… */
  alt?: string[];
  /** …and the days something was overdue (which start a streak over). */
  broke?: string[];
}

/** Marker left when an assignment is deleted, so sync doesn't bring it back from an older copy. */
export interface Tombstone {
  id: string;
  at: number; // epoch ms of the deletion
}

export interface Settings {
  dailyStudyMinutes: number;
  studyStartTime: string; // 'HH:mm'
  studyEndTime: string; // 'HH:mm' — no study is scheduled after this (and never past midnight)
  blockMinutes: number;
  breakMinutes: number;
  matrixMaxDays: number;
  /** Matrix: the time axis evenly spaced, or with more room for what's due soon. */
  matrixScale?: 'even' | 'soon';
  /** Matrix: where the lines between the quadrants go: urgent within this many days, important from this score up. */
  matrixUrgentDays?: number;
  matrixImportantAt?: number;
  /** Matrix: dots rise as their deadline nears (on unless set false). */
  matrixClimb?: boolean;
  /** Matrix: titles next to the dots: none, the few that matter most, or every one there's room for. */
  matrixLabels?: 'off' | 'top' | 'all';
  matrixDots?: 'small' | 'medium' | 'large';
  /** Matrix: every dot the same size, however long the work takes. */
  matrixSameSize?: boolean;
  /** Matrix: dots in the theme's color, or a color for each type of work. */
  matrixColor?: 'theme' | 'type';
  /** Matrix: tint the quadrants (off unless set true). */
  matrixShade?: boolean;
  /** Matrix: the events' names on their bands and dots (on unless set false). */
  matrixEventNames?: boolean;
  /** Matrix: grid lines, the quadrants' names, and the scroll wheel zooming (on unless set false). */
  matrixGrid?: boolean;
  matrixNames?: boolean;
  matrixWheel?: boolean;
  theme: string; // color theme id (see lib/themes.ts)
  remindersEnabled: boolean; // once-a-day browser notification for due/overdue work
  planAlerts?: boolean; // alert at each study block / break as the schedule progresses
  /** With Alerts on: a sound when a block with several assignments moves on to the next one (on unless set false). */
  switchAlerts?: boolean;
  /** Layout: where the window tabs go — a bar across the top, or a sidebar on the left or right. */
  nav?: 'top' | 'left' | 'right';
  /** Layout: how windows and cards look — square boxes, rounded cards, or minimal (no outlines). */
  windowStyle?: 'boxed' | 'rounded' | 'minimal';
  /** Layout: spacing and text size. */
  density?: 'comfortable' | 'compact';
  /** Appearance: the faint scanline effect over the screen (on unless set false). */
  scanlines?: boolean;
  /** Pets: little pixel pets that stroll along the bottom of the screen (off unless set true). */
  petsOn?: boolean;
  /** Pets: which ones come out (defaults to the cat). */
  pets?: import('./lib/petArt').PetKind[];
  /** Pets: on the Matrix, their special moves happen to the real dots, not to little pages. */
  petDots?: boolean;
  /** Off (false): pets stay off the tops of your windows. */
  petWindows?: boolean;
  /** Pets: how many tails the kitsune has grown (never goes down). */
  petTails?: number;
  /** Pets: the assignments the wendigo has eaten, and the day it ate them (it's back to its usual size the day after). */
  petMeals?: { day: string; ids: string[] };
  /** Pets: progress toward each creature's new look (see lib/milestones), and which look each one wears. */
  petProgress?: Partial<Record<import('./lib/petArt').PetKind, PetProgress>>;
  petLooks?: Partial<Record<import('./lib/petArt').PetKind, string>>;
  /** Pets: today's plan was all done at `at` (it counts toward the unicorn's look if it's still done a little later). */
  petPlanDone?: { day: string; at: number };
  /** Pets: days something overdue was deleted or pushed back (so the day doesn't count as a clean record). */
  petBlots?: string[];
  /** The days you've been in, for the daily streak (see lib/streak). */
  visits?: import('./lib/streak').Visits;
  /**
   * Pets: their hat. Unset, it's this season's; 'none', no hat; a season, that season's hat (any time of year), once
   * they've earned it (with its coat: see lib/seasons).
   */
  petHat?: import('./lib/petArt').Season | 'none';
  /** Pets: which half of the world's seasons to follow. */
  petSouth?: boolean;
  /** Pets: this season's days with something finished, toward its coat (see lib/seasons)… */
  petSeason?: { key: string; days: string[] };
  /** …the seasons earned (each one's coat, and its hat to keep), and the coat they have on (none: their own colors). */
  petCoats?: import('./lib/petArt').Season[];
  petCoat?: import('./lib/petArt').Season;
}

export interface PlanSegment {
  assignmentId: string;
  minutes: number;
  /** In a plan block: this task is checked off (each task in a block has its own checkbox). */
  done?: boolean;
}

export interface PlanBlock {
  id: string;
  start: string; // 'HH:mm'
  end: string;
  kind: 'study' | 'break' | 'event'; // 'event' = a fixed commitment the plan schedules around
  segments: PlanSegment[];
  done: boolean;
  /** You changed what this block works on: rebuilds keep it as is (until ↻ Regenerate). */
  edited?: boolean;
  /** Study blocks: a break length you set by hand for the break right after this block (minutes). */
  breakAfter?: number;
  /** Set when the study window cut this block short: its original size, so widening the window restores it. */
  full?: { start: string; end: string; segments: PlanSegment[] };
}

export interface DailyPlan {
  date: string;
  blocks: PlanBlock[];
  locked: boolean;
  overloadMinutes: number;
  overload: PlanSegment[];
  windowCut?: boolean; // some study didn't fit before the study end time
  /** Assignments you chose to work on today; when unset, Miridian picks by priority. */
  picks?: string[];
}

export interface PersistedState {
  schemaVersion: 1;
  assignments: Assignment[];
  settings: Settings;
  plan?: DailyPlan;
  deleted?: Tombstone[]; // recent deletions (for sync)
  settingsAt?: number; // epoch ms settings last changed (for sync)
}

export type Quadrant = 'do' | 'plan' | 'quick' | 'later';

export interface Scores {
  d: number; // whole calendar days remaining (negative = overdue), for text labels
  dd: number; // continuous days until end of due day (per-hour precision), for position/urgency
  remaining: number; // minutes
  I: number; // base importance (type + size) — used for scoring, scheduling, the list
  Ieff: number; // effective importance for the matrix: climbs toward a cap as the deadline nears
  U: number;
  P: number;
  quadrant: Quadrant;
  overdue: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyStudyMinutes: 180,
  studyStartTime: '16:00',
  studyEndTime: '23:00',
  blockMinutes: 45,
  breakMinutes: 10,
  matrixMaxDays: 21,
  theme: 'ocean',
  remindersEnabled: false,
  planAlerts: false,
};
