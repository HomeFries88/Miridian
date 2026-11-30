import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { syncConfigured } from '../lib/sync';
import type { Win } from './HomeView';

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

interface Step {
  win: Win;
  target?: string; // data-tour value to spotlight; none = centered card
  title: string;
  body: string;
}

function steps(hasSamples: boolean): Step[] {
  return [
    {
      win: 'home',
      title: 'Welcome to Miridian',
      body: 'Miridian sorts your schoolwork by how urgent and how important it is, then builds you a study schedule for today. This tour takes about a minute.',
    },
    { win: 'home', target: 'tabs', title: 'Five windows', body: 'Switch with these tabs, or press 1–5: Home, Matrix, Plan, Calendar and Feedback.' },
    {
      win: 'matrix',
      target: 'input',
      title: 'Add your work',
      body: 'Type an assignment with its due date, type and a time estimate. You can also bring work in by pasting from Google Classroom, or from your calendar or email.',
    },
    {
      win: 'matrix',
      target: 'matrix',
      title: 'The matrix',
      body: 'Every dot is an assignment. Further left is due sooner, higher up is more important, and bigger dots take longer. Top-left is DO NOW. Click a dot to edit it.',
    },
    { win: 'matrix', target: 'list', title: 'Your list', body: 'Everything in priority order. Check things off as you finish them, and press / to search.' },
    {
      win: 'plan',
      target: 'timeline',
      title: 'Today’s plan',
      body: 'Miridian splits your work into study blocks with breaks, most urgent first. Tick each block as you finish it.',
    },
    {
      win: 'plan',
      target: 'scheduler',
      title: 'Tune your day',
      body: 'Set your daily study budget, start time and block length here, and the schedule rebuilds right away. Switch on Alerts above the schedule for a nudge at each block.',
    },
    { win: 'calendar', target: 'calendar', title: 'Calendar', body: 'Everything laid out by due date. Click any item to edit it.' },
    {
      win: 'home',
      target: 'settings',
      title: 'Settings',
      body: `Themes, reminders and backups${syncConfigured() ? ', plus sync across devices with a username and password' : ''}.`,
    },
    {
      win: 'home',
      target: 'replay',
      title: 'You’re all set',
      body: `Replay this tour any time from this button.${hasSamples ? ' The sample assignments show how things work; clear them from the Matrix when you’re ready to add your own.' : ''}`,
    },
  ];
}

const CARD_W = 340;
const PAD = 6;

/** Spotlight walkthrough: switches windows as it goes and highlights each part. */
export function Tour({ show, onClose }: { show: (w: Win, mobilePane?: 'input' | 'list' | 'matrix') => void; onClose: () => void }) {
  const hasSamples = useStore((s) => s.assignments.some((a) => a.id.startsWith('sample-')));
  const [list] = useState(() => steps(hasSamples));
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [cardH, setCardH] = useState(180);
  const card = useRef<HTMLDivElement>(null);
  const step = list[i];
  const last = i === list.length - 1;

  const finish = () => {
    markDone();
    onClose();
  };

  // Show the step's window, then keep measuring its target (layout can settle late).
  useEffect(() => {
    const t0 = step.target;
    show(step.win, t0 === 'input' || t0 === 'list' || t0 === 'matrix' ? t0 : undefined);
    setRect(null);
    const measure = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
      const r = el?.getBoundingClientRect();
      setRect(r && r.width > 0 && r.height > 0 ? r : null);
    };
    const first = requestAnimationFrame(() => {
      document.querySelector(`[data-tour="${step.target}"]`)?.scrollIntoView({ block: 'nearest' });
      measure();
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
    card.current?.querySelector<HTMLButtonElement>('.btn.primary')?.focus();
  }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, list.length - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
      else return;
      e.preventDefault();
      e.stopPropagation();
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
    else style = { top: Math.max((vh - cardH) / 2, 12), left: rect.right + w + 24 < vw ? rect.right + 12 : Math.max((vw - w) / 2, 12), width: w };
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
        <div className="tour-count dim small">
          {i + 1} / {list.length}
        </div>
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
