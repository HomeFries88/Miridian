import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { actions, getState, useStore } from '../store';
import { fmt12, fmtMinutes, hhmmToMin } from '../lib/dates';
import { notifySupported, requestNotify } from '../lib/notify';
import { alarm, breakOver, chime, switchOver } from '../lib/sounds';
import { getAttention } from '../lib/attention';
import { closePopout, openPopout, popoutOpen, popoutSupported, syncTheme, usePopout } from '../lib/popout';
import type { PlanBlock } from '../types';

/**
 * Shared on/off switch for plan alerts across every open tab of this browser.
 * Each tab keeps its own copy of settings in memory, so without this a tab
 * opened before you turned alerts off would keep alerting. Value: '1:<ts>' / '0:<ts>'.
 */
const ALERT_KEY = 'eisen.planAlerts';
const broadcastAlerts = (on: boolean) => {
  try {
    localStorage.setItem(ALERT_KEY, `${on ? 1 : 0}:${Date.now()}`);
  } catch {
    /* storage blocked */
  }
};
/** False if any tab most recently switched alerts off. */
const sharedAlertsAllowed = () => {
  try {
    return !localStorage.getItem(ALERT_KEY)?.startsWith('0');
  } catch {
    return true;
  }
};

/** Same idea for the switch-assignment alarm (on unless a tab turned it off). */
const SWITCH_KEY = 'eisen.switchAlerts';
const broadcastSwitch = (on: boolean) => {
  try {
    localStorage.setItem(SWITCH_KEY, `${on ? 1 : 0}:${Date.now()}`);
  } catch {
    /* storage blocked */
  }
};
const sharedSwitchAllowed = () => {
  try {
    return !localStorage.getItem(SWITCH_KEY)?.startsWith('0');
  } catch {
    return true;
  }
};

/** Turn plan alerts on or off (here and in every other open tab). Used by the timer card and Settings. */
export async function setPlanAlerts(on: boolean) {
  if (on) {
    const ok = notifySupported() ? await requestNotify() : false;
    actions.setSettings({ planAlerts: true });
    broadcastAlerts(true);
    alarm(); // let them hear what it sounds like (this click also unlocks sound for later)
    actions.toast(ok ? 'Plan alerts on — this alarm plays at each block.' : 'Plan alerts on — this alarm plays at each block (allow notifications for pop-ups too).');
  } else {
    actions.setSettings({ planAlerts: false });
    broadcastAlerts(false);
    actions.toast('Plan alerts off in every tab.');
  }
}

/** Turn the switch-assignment alarm on or off (every open tab). */
export function setSwitchAlerts(on: boolean) {
  actions.setSettings({ switchAlerts: on });
  broadcastSwitch(on);
  if (on) switchOver(); // what it sounds like
  actions.toast(on ? 'Switch alarm on — it plays when a block moves on to its next assignment.' : 'Switch alarm off. Other alerts still play.');
}

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (sec: number) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;

type Timed = { b: PlanBlock; s: number; e: number };

/** Re-render every second (smooth countdown + boundary detection). */
function useSecondTick() {
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
}

/** Where today's plan stands right now: the running block, the next one, and what to show. */
function useClock() {
  const plan = useStore((s) => s.plan);
  const assignments = useStore((s) => s.assignments);
  const studyEnd = useStore((s) => s.settings.studyEndTime || '23:00');
  useSecondTick();

  const byId = useMemo(() => new Map(assignments.map((a) => [a.id, a.title])), [assignments]);
  const blocks = useMemo(() => {
    // Plans stop before midnight; an older saved plan might still run past it — ignore
    // anything after the wrap rather than mistiming it.
    const out: Timed[] = [];
    for (const b of plan?.blocks ?? []) {
      const s = hhmmToMin(b.start) * 60;
      let e = hhmmToMin(b.end) * 60;
      if (out.length && s < out[out.length - 1].s) break; // wrapped past midnight
      if (e <= s) e = 24 * 3600; // ends at/after midnight → treat as ending at midnight
      out.push({ b, s, e });
    }
    return out;
  }, [plan]);

  const now = new Date();
  const secNow = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const active = blocks.find((x) => secNow >= x.s && secNow < x.e) ?? null;
  const upcoming = blocks.find((x) => x.s > secNow) ?? null;
  // Key transitions on the block's start time + kind, NOT its id: the plan gets
  // regenerated (new ids) on any settings change, which must not trip an alert.
  const activeSig = active ? `${active.b.start}|${active.b.kind}` : null;

  // In a study block with several assignments, which one you should be on now: each gets
  // its share of the block's time, in order. (-1 when that doesn't apply.)
  let seg = -1;
  if (active && active.b.kind === 'study' && active.b.segments.length > 1) {
    const total = active.b.segments.reduce((t, x) => t + x.minutes, 0) || 1;
    const into = ((secNow - active.s) / (active.e - active.s)) * total;
    seg = 0;
    for (let sum = 0; seg < active.b.segments.length - 1; seg++) {
      sum += active.b.segments[seg].minutes;
      if (into < sum) break;
    }
  }

  const titlesOf = (segs: { assignmentId: string }[]) => segs.map((seg) => byId.get(seg.assignmentId) ?? '…').join(' + ');
  const headOf = (b: PlanBlock): { head: string; detail: string } => {
    if (b.kind === 'break') return { head: 'Break', detail: 'Rest your eyes ☕' };
    if (b.kind === 'event') return { head: 'Event', detail: titlesOf(b.segments) };
    return { head: 'Focus', detail: titlesOf(b.segments) };
  };

  let view: { state: 'active' | 'soon' | 'done'; head: string; detail: string; remain: number; pct: number } | null = null;
  if (blocks.length) {
    if (active) {
      const { head, detail } = headOf(active.b);
      view = { state: 'active', head, detail, remain: active.e - secNow, pct: ((secNow - active.s) / (active.e - active.s)) * 100 };
    } else if (upcoming) {
      const { head: h, detail: d } = headOf(upcoming.b);
      view = { state: 'soon', head: 'Up next', detail: `${h === 'Focus' ? d : h} at ${fmt12(upcoming.b.start)}`, remain: upcoming.s - secNow, pct: 0 };
    } else {
      const ended = secNow >= hhmmToMin(studyEnd) * 60;
      view = { state: 'done', head: 'All done', detail: ended ? `Your study time ended at ${fmt12(studyEnd)} — nice work.` : 'Schedule finished for today — nice work.', remain: 0, pct: 0 };
    }
  }
  return { active, activeSig, seg, byId, headOf, view };
}

type View = ReturnType<typeof useClock>['view'];

const clockText = (view: NonNullable<View>) =>
  view.state === 'done' ? '' : view.state === 'active' ? mmss(view.remain) : `in ${fmtMinutes(Math.ceil(view.remain / 60))}`;

/** The countdown itself — used by the card in the Plan and by the pop-out window. */
function ClockFace({ view }: { view: NonNullable<View> }) {
  return (
    <div className="focus-main">
      <div className="focus-head">
        <span className="focus-kind">{view.head}</span>
        {view.state !== 'done' && <span className="focus-clock">{clockText(view)}</span>}
      </div>
      <div className="focus-detail">{view.detail}</div>
      {view.state === 'active' && (
        <div className="focus-bar" aria-hidden>
          <i style={{ width: `${Math.min(Math.max(view.pct, 0), 100)}%` }} />
        </div>
      )}
    </div>
  );
}

/**
 * Runs app-wide (whatever page you're on): fires the plan alerts at each change of
 * block and draws the pop-out timer window when it's open.
 *  - a study block's time ran out (and it wasn't already checked off) → a chime;
 *  - a break ran out → a "ding-dong" doorbell (instead of the alarm);
 *  - a new block starts → the alarm (just after the chime, if both happen together).
 *  - partway through a block with several assignments, time for the next one → a rising
 *    "bwoop" (its own Switch alarm setting, so you can turn just this one off).
 * Each also brings up a notification that stays until clicked (clicking jumps to the
 * Miridian tab) and flashes the tab title while you're elsewhere. All follow the Alerts switch.
 */
export function PlanAlerts() {
  const alertsOn = useStore((s) => !!s.settings.planAlerts);
  const theme = useStore((s) => s.settings.theme);
  const switchOn = useStore((s) => s.settings.switchAlerts !== false);
  const { active, activeSig, seg, byId, headOf, view } = useClock();
  const pip = usePopout();
  const [pingAt, setPingAt] = useState(0); // the pop-out flashes for a few seconds after an alert

  // Follow alert on/off changes made in other tabs.
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== ALERT_KEY || !e.newValue) return;
      const want = e.newValue.startsWith('1');
      if (want !== !!getState().settings.planAlerts) actions.setSettings({ planAlerts: want });
    };
    const onSwitch = (e: StorageEvent) => {
      if (e.key !== SWITCH_KEY || !e.newValue) return;
      const want = e.newValue.startsWith('1');
      if (want !== (getState().settings.switchAlerts !== false)) actions.setSettings({ switchAlerts: want });
    };
    window.addEventListener('storage', onSwitch);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('storage', on);
      window.removeEventListener('storage', onSwitch);
    };
  }, []);

  // Keep the pop-out's colors in step with the theme.
  useEffect(() => syncTheme(pip), [pip, theme]);

  const alertsRef = useRef(alertsOn);
  alertsRef.current = alertsOn;
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastRef = useRef(active); // the block that was active as of the previous render
  const prevRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = activeSig;
    if (prev === undefined || prev === activeSig) return; // first mount / no real transition
    if (!alertsRef.current || !sharedAlertsAllowed()) return; // alerts off (here or in another tab)
    setPingAt(Date.now());

    // Did the previous block just run its full time? (Not when the plan was merely rebuilt.)
    const ended = lastRef.current;
    const d = new Date();
    const sec = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    const ranOut = !!ended && sec >= ended.e - 1 && sec < ended.e + 120;
    const timeUp = ranOut && ended!.b.kind === 'study' && !ended!.b.done;
    if (timeUp) chime();

    // A break just ended → its own "ding-dong" in place of the usual alarm.
    if (ranOut && ended!.b.kind === 'break' && activeSig) {
      getAttention("Miridian — break's over", `Back to it: ${headOf(activeRef.current!.b).detail}`, "🔔 Break's over!");
      breakOver();
      return;
    }

    if (!activeSig) {
      // Nothing starts right away (last block, or a gap) — the chime is the whole alert.
      if (timeUp) getAttention('Miridian — study block done', `${headOf(ended!.b).detail}\nCheck it off in your plan.`, '✅ Block done!');
      return;
    }
    const { head, detail } = headOf(activeRef.current!.b);
    getAttention(`Miridian plan alert — ${head}`, detail, head === 'Break' ? '☕ Break time!' : head === 'Event' ? `📅 ${detail}` : `⏰ Focus: ${detail}`);
    if (timeUp) setTimeout(alarm, 700); // let the chime finish first
    else alarm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSig]);
  // Partway through a block with several assignments: time to move on to the next one.
  const switchRef = useRef(switchOn);
  switchRef.current = switchOn;
  const segSig = seg >= 0 ? `${activeSig}|${seg}` : null;
  const prevSegRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevSegRef.current;
    prevSegRef.current = segSig;
    // Only a move within the same block (a new block has its own alarm), and only forward.
    if (prev == null || segSig == null || !segSig.startsWith(`${activeSig}|`) || !prev.startsWith(`${activeSig}|`)) return;
    if (Number(prev.split('|').pop()) >= seg) return;
    if (!alertsRef.current || !sharedAlertsAllowed() || !switchRef.current || !sharedSwitchAllowed()) return;
    const b = activeRef.current?.b;
    if (!b || b.done) return;
    const from = b.segments[seg - 1];
    const to = b.segments[seg];
    if (!to || to.done || from?.done) return; // already finished early and moved on, or nothing left to switch to
    setPingAt(Date.now());
    const next = byId.get(to.assignmentId) ?? 'the next assignment';
    getAttention('Miridian — switch assignments', `Next up: ${next} (${fmtMinutes(to.minutes)})`, `🔀 Switch: ${next}`);
    switchOver();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segSig]);

  // Remember what's active for the next render (runs after the check above).
  useEffect(() => {
    lastRef.current = active;
  });

  if (!pip) return null;
  const ping = Date.now() - pingAt < 4000;
  // The pop-out's text fills its window; the CSS needs to know how many letters have to fit.
  const fit = { '--clock-len': view ? clockText(view).length : 0, '--kind-len': (view?.head ?? 'Miridian').length } as CSSProperties;
  return createPortal(
    <div className={`focus-card pip-card focus-${view?.state ?? 'done'}${ping ? ' pip-ping' : ''}`} style={fit}>
      {view ? (
        <ClockFace view={view} />
      ) : (
        <div className="focus-main">
          <span className="focus-kind">Miridian</span>
          <div className="focus-detail">Nothing scheduled right now.</div>
        </div>
      )}
    </div>,
    pip.document.body,
  );
}

/** Open the pop-out timer, or close it if it's open (its button in the Plan, and the T key). */
export async function togglePopout() {
  if (popoutOpen()) return closePopout();
  try {
    await openPopout();
  } catch {
    actions.toast('The pop-out timer needs Chrome, with Miridian open in its own tab.');
  }
}

/** The timer card in the Plan: countdown, Alerts switch and the pop-out button. */
export function FocusTimer() {
  const alertsOn = useStore((s) => !!s.settings.planAlerts);
  const switchOn = useStore((s) => s.settings.switchAlerts !== false);
  const { view } = useClock();
  const pip = usePopout();

  if (!view) return null;
  return (
    <div className={`focus-card no-print focus-${view.state}`} aria-live="polite">
      <ClockFace view={view} />
      <div className="focus-side">
        {popoutSupported() && (
          <button className="btn small focus-pop" onClick={() => void togglePopout()} title="A small timer window that stays on top of your other windows">
            {pip ? 'Close pop-out' : '⧉ Pop out'} <kbd>T</kbd>
          </button>
        )}
        <label className="focus-toggle" title="Alert me at each block and break">
          <input type="checkbox" checked={alertsOn} onChange={() => void setPlanAlerts(!alertsOn)} />
          Alerts
        </label>
        {alertsOn && (
          <label className="focus-toggle" title="In a block with more than one assignment, a different sound when it's time to move on to the next one">
            <input type="checkbox" checked={switchOn} onChange={() => setSwitchAlerts(!switchOn)} />
            Switch alarm
          </label>
        )}
      </div>
    </div>
  );
}
