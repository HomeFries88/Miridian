import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { syncConfigured } from '../lib/sync';
import { THEME_GROUPS } from '../lib/themes';
import { PETS, petSvg, type PetKind } from '../lib/petArt';
import { popoutSupported } from '../lib/popout';
import type { Win } from './HomeView';
import type { Cat } from './SettingsDrawer';

const DONE_KEY = 'eisen.tourDone';

/** Should the tour open on its own? Only for someone who has never used the app here. */
export function isFirstVisit(signedIn: boolean): boolean {
  try {
    if (localStorage.getItem(DONE_KEY)) return false;
    const returning = signedIn || !!localStorage.getItem('eisen.v1');
    if (returning) localStorage.setItem(DONE_KEY, '1'); // existing users never get it auto-shown
    return !returning;
  } catch {
    return false;
  }
}
const markDone = () => {
  try {
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    /* storage blocked */
  }
};

type Pane = 'input' | 'list' | 'matrix';
/** The tour comes in parts, so you can jump straight to the one you want. */
type Part = 'Start' | 'Matrix' | 'Plan' | 'More' | 'Style' | 'Pets';

interface Step {
  part: Part;
  win: Win;
  pane?: Pane; // phones show one Matrix panel at a time: which one
  settings?: Cat; // opens Settings here
  target?: string; // data-tour value to spotlight; none = centered card
  scroll?: string; // data-tour value to bring to the top of the target
  title: string;
  body: string;
  art?: boolean; // a few pets walk across the card
}

function steps(hasSamples: boolean): Step[] {
  const mac = /Mac|iP/.test(navigator.platform);
  const [dark, light] = THEME_GROUPS.map((g) => g.themes.length);
  const all: (Step | false)[] = [
    // ── Start ──
    {
      part: 'Start',
      win: 'home',
      title: 'Welcome to Miridian',
      body: 'Miridian sorts your schoolwork by how urgent and how important it is, then builds you a study schedule for today. The tour takes about three minutes. Use the names above to jump to any part.',
    },
    { part: 'Start', win: 'home', target: 'tabs', title: 'Five windows', body: 'Switch with these tabs, or press 1–5: Home, Matrix, Plan, Calendar and Feedback.' },
    {
      part: 'Start',
      win: 'home',
      target: 'stats',
      title: 'Your day at a glance',
      body: 'Home counts what’s overdue, due and done. When something is due today or late, a Due soon bar shows it at the top of every window.',
    },
    {
      part: 'Start',
      win: 'home',
      target: 'streak',
      title: 'Your daily streak',
      body: 'Every day you come back adds to the flame, here and in the top bar. Miss a day and it starts again from one. Keep it going for 30 days and the dog earns a new look.',
    },
    // ── Matrix ──
    {
      part: 'Matrix',
      win: 'matrix',
      pane: 'input',
      target: 'input',
      title: 'Add your work',
      body: 'Type an assignment with its due date, type and a time estimate. You can also bring work in by pasting from Google Classroom, or from your calendar or email. Press N to start a new one from anywhere.',
    },
    {
      part: 'Matrix',
      win: 'matrix',
      pane: 'input',
      target: 'repeat',
      title: 'Things that repeat',
      body: 'For homework or practice that comes around again, pick how often and how many times. Type INF and it never ends.',
    },
    {
      part: 'Matrix',
      win: 'matrix',
      pane: 'matrix',
      target: 'matrix',
      title: 'The matrix',
      body: 'Every dot is an assignment. Further left is due sooner, higher up is more important, and bigger dots take longer. Top-left is DO NOW. Click a dot to edit it, zoom with the buttons on the right, and use the switches above to show events or finished work. Titles, colors and more are in Settings → Matrix.',
    },
    {
      part: 'Matrix',
      win: 'matrix',
      pane: 'list',
      target: 'list',
      title: 'Your list',
      body: 'Everything in priority order, or sort it by due date. Check things off as you finish them, and press / to search. Anything that repeats is folded up under Recurring.',
    },
    {
      part: 'Matrix',
      win: 'matrix',
      target: 'undo',
      title: 'Undo',
      body: `Deleted or checked off the wrong thing? This takes back adding, deleting and completing. So does ${mac ? '⌘Z' : 'Ctrl+Z'}; add Shift to redo.`,
    },
    // ── Plan ──
    {
      part: 'Plan',
      win: 'plan',
      target: 'timeline',
      title: 'Today’s plan',
      body: 'Miridian splits your work into study blocks with breaks, most urgent first, and works around your events. A block can hold several assignments: tick each one as you finish it.',
    },
    {
      part: 'Plan',
      win: 'plan',
      target: 'block',
      title: 'Change any block or break',
      body: 'The pencil on a block swaps what it’s for, adds another assignment or takes one out. The pencil beside a break changes how long it lasts. The rest of the day re-plans around your changes.',
    },
    {
      part: 'Plan',
      win: 'plan',
      target: 'timer',
      title: 'The timer',
      body: `It counts down to your next block or break. Turn on Alerts to hear a sound at each one, with a separate switch alarm for moving on inside a shared block.${popoutSupported() ? ' Pop out, or the T key, opens a small timer that stays on top of your other windows.' : ''}`,
    },
    {
      part: 'Plan',
      win: 'plan',
      target: 'scheduler',
      title: 'Tune your day',
      body: 'Set your daily study budget, when you start and stop, and how long blocks and breaks are. The schedule rebuilds right away.',
    },
    {
      part: 'Plan',
      win: 'plan',
      target: 'work',
      title: 'Choose what to work on',
      body: 'Check a few assignments here and today’s plan uses only those. Leave them all unchecked and Miridian picks by priority.',
    },
    {
      part: 'Plan',
      win: 'plan',
      target: 'todo',
      title: 'To-do and quick tasks',
      body: 'Small things like “get form signed” don’t need study time. Add them here as tasks and check them off alongside today’s study.',
    },
    // ── More ──
    { part: 'More', win: 'calendar', target: 'calendar', title: 'Calendar', body: 'Everything laid out by due date, colored by priority. Click any item to edit it.' },
    {
      part: 'More',
      win: 'plan',
      target: 'export',
      title: 'Export and print',
      body: 'Save your assignments as a spreadsheet, text or backup file, or print today’s plan.',
    },
    syncConfigured() && {
      part: 'More',
      win: 'feedback',
      target: 'feedback',
      title: 'Feedback',
      body: 'Got an idea or found a bug? Write it here and it goes straight to the developer.',
    },
    {
      part: 'More',
      win: 'home',
      target: 'settings',
      title: 'Settings',
      body: `Daily reminders, backups and the full list of keyboard shortcuts are in here${syncConfigured() ? ', plus sync across devices with a username and password' : ''}. Let’s look inside.`,
    },
    // ── Style ──
    {
      part: 'Style',
      win: 'home',
      settings: 'appearance',
      target: 'settings-pane',
      title: 'Themes',
      body: `Pick from ${dark} dark and ${light} light themes. The whole app changes color, including the matrix and the pop-out timer.`,
    },
    {
      part: 'Style',
      win: 'home',
      settings: 'layout',
      target: 'settings-pane',
      title: 'Layout',
      body: 'Move the tabs to a sidebar, round off the windows or drop their outlines, and choose roomy or compact spacing.',
    },
    // ── Pets ──
    {
      part: 'Pets',
      win: 'home',
      settings: 'pets',
      target: 'settings-pane',
      title: 'Pets',
      body: 'With Show pets on, they live along the bottom of the screen. The climbers get up on your windows (you can switch that off here), and they all play together, nap through your breaks and cheer when you check off work. Click one to say hi.',
      art: true,
    },
    {
      part: 'Pets',
      win: 'home',
      settings: 'pets',
      target: 'settings-pane',
      scroll: 'pets-guide',
      title: 'The pet guide',
      body: `Open the pet guide (or press G) to meet all ${PETS.length}, from everyday animals to mythical creatures, and choose as many as you like. Each has a special move you set off by using Miridian, like finishing early or changing the theme, and some earn a new look along the way.`,
    },
    {
      part: 'Pets',
      win: 'home',
      settings: 'pets',
      target: 'settings-pane',
      scroll: 'pets-dots',
      title: 'Pets on the Matrix',
      body: 'With this on, their special moves happen to your real dots on the Matrix. The pet guide shows how they react to each other’s powers.',
    },
    {
      part: 'Pets',
      win: 'home',
      target: 'replay',
      title: 'You’re all set',
      body: `Replay this tour any time from this button.${hasSamples ? ' The sample assignments show how things work; clear them from the Matrix when you’re ready to add your own.' : ''}`,
    },
  ];
  return all.filter((s): s is Step => !!s);
}

const find = (key: string) => document.querySelector<HTMLElement>(`[data-tour="${key}"]`);

/** The part of it you can actually see: what its scrolling panels and the screen cut off doesn't count. */
function seen(el: HTMLElement): DOMRect | null {
  const r = el.getBoundingClientRect();
  let [l, t, rt, b] = [Math.max(r.left, 0), Math.max(r.top, 0), Math.min(r.right, window.innerWidth), Math.min(r.bottom, window.innerHeight)];
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === 'visible') continue;
    const q = p.getBoundingClientRect();
    [l, t, rt, b] = [Math.max(l, q.left), Math.max(t, q.top), Math.min(rt, q.right), Math.min(b, q.bottom)];
  }
  return rt - l > 4 && b - t > 4 ? new DOMRect(l, t, rt - l, b - t) : null;
}

const PARADE: PetKind[] = ['cat', 'penguin', 'fox', 'raiju', 'dragon'];
/** A few pets, walking on the spot. */
function Parade() {
  const [step, setStep] = useState(0);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (still) return;
    const t = setInterval(() => setStep((n) => (n + 1) % 4), 170);
    return () => clearInterval(t);
  }, [still]);
  return (
    <div className="tour-pets" aria-hidden>
      {PARADE.map((k) => (
        <span key={k} dangerouslySetInnerHTML={{ __html: petSvg(k, still ? { pose: 'sit' } : { pose: 'walk', step }) }} />
      ))}
    </div>
  );
}

const CARD_W = 364;
const PAD = 6;

/** Spotlight walkthrough: switches windows (and opens Settings) as it goes and highlights each part. */
export function Tour({ show, onClose }: { show: (w: Win, pane?: Pane, settings?: Cat) => void; onClose: () => void }) {
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const [list] = useState(() => steps(hasSamples));
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [cardH, setCardH] = useState(180);
  const card = useRef<HTMLDivElement>(null);
  const step = list[i];
  const last = i === list.length - 1;
  const parts = [...new Set(list.map((s) => s.part))];

  const finish = () => {
    markDone();
    onClose();
  };

  // Show the step's window, then keep measuring its target (layout can settle late).
  useEffect(() => {
    show(step.win, step.pane, step.settings);
    setRect(null);
    const measure = () => {
      const el = step.target ? find(step.target) : null;
      setRect(el && seen(el));
    };
    const first = requestAnimationFrame(() => {
      const el = step.target ? find(step.target) : null;
      // Long things start from the top; a small one goes mid-screen, clear of anything pinned to the edges.
      if (el) el.scrollIntoView({ block: el.offsetHeight < window.innerHeight / 3 && !step.settings ? 'center' : 'nearest' });
      if (el && step.settings) {
        const inner = step.scroll ? find(step.scroll) : null;
        el.scrollTop = inner ? el.scrollTop + inner.getBoundingClientRect().top - el.getBoundingClientRect().top - 12 : 0;
      }
      measure();
      card.current?.querySelector<HTMLButtonElement>('.btn.primary')?.focus(); // (Settings takes the focus when it opens)
    });
    const t = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(t);
      window.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  useLayoutEffect(() => {
    if (card.current) setCardH(card.current.offsetHeight);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, list.length - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
      else if (e.key === 'Tab') {
        // Keep to the card's own buttons, not the window behind it.
        const all = [...(card.current?.querySelectorAll('button') ?? [])];
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation(); // (Settings listens for Escape and Tab as well)
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Place the card below the target, else above, else beside / centered.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(CARD_W, vw - 24);
  let style: React.CSSProperties;
  if (rect) {
    const below = rect.bottom + PAD + 12;
    const above = rect.top - PAD - 12 - cardH;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - w / 2, 12), vw - w - 12);
    if (below + cardH < vh - 12) style = { top: below, left, width: w };
    else if (above > 12) style = { top: above, left, width: w };
    else {
      const beside = rect.right + PAD + w + 24 < vw ? rect.right + PAD + 12 : rect.left - PAD - w - 24 > 0 ? rect.left - PAD - 12 - w : null;
      // No room anywhere: over its bottom right corner (on the matrix, that's where the least pressing work is).
      style = beside === null ? { top: Math.max(vh - cardH - 16, 12), left: Math.max(rect.right - w - 12, 12), width: w } : { top: Math.max((vh - cardH) / 2, 12), left: beside, width: w };
    }
  } else {
    style = { top: Math.max((vh - cardH) / 2, 12), left: (vw - w) / 2, width: w };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className={`tour-block ${rect ? '' : 'dim'}`} />
      {rect && (
        <div
          className="tour-spot"
          style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
          aria-hidden
        />
      )}
      <div ref={card} className="tour-card" style={style}>
        <div className="tour-parts">
          {parts.map((p) => (
            <button key={p} className={p === step.part ? 'on' : ''} aria-current={p === step.part ? 'step' : undefined} onClick={() => setI(list.findIndex((s) => s.part === p))}>
              {p}
            </button>
          ))}
          <span className="tour-count dim small">
            {i + 1} / {list.length}
          </span>
        </div>
        {step.art && <Parade />}
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour-actions">
          {!last && (
            <button className="linkish" onClick={finish}>
              Skip tour
            </button>
          )}
          <span className="tour-nav">
            {i > 0 && (
              <button className="btn" onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            <button className="btn primary" onClick={() => (last ? finish() : setI(i + 1))}>
              {last ? 'Done' : 'Next'}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
