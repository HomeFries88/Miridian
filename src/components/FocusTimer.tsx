import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, getState, useStore } from '../store';
import { fmt12, fmtMinutes, hhmmToMin } from '../lib/dates';
import { notifyPermission, notifySupported, requestNotify } from '../lib/notify';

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

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (sec: number) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;

/**
 * Alarm-clock style alert via Web Audio (no asset needed): three bursts of four
 * quick "beep-beep-beep-beep"s, about 2 seconds in all. Hard to miss, but the tone is
 * rounded off (filtered) and kept at a moderate volume so it isn't harsh.
 */
let audio: AudioContext | null = null;
export function alarm() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx(); // one shared context — browsers limit how many a page may open
    const ctx = audio;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // may be refused until the page is clicked

    // Square wave = the classic digital alarm-clock buzz; the low-pass takes the edge off.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    const volume = ctx.createGain();
    volume.gain.value = 0.12; // moderate (a bit under the old ping) — square waves sound louder than their gain
    filter.connect(volume);
    volume.connect(ctx.destination);

    const BEEP = 0.075, GAP = 0.055, BURSTS = 3, PER_BURST = 4, PAUSE = 0.4;
    let t = ctx.currentTime + 0.05;
    for (let burst = 0; burst < BURSTS; burst++) {
      for (let i = 0; i < PER_BURST; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.value = 1320;
        o.connect(g);
        g.connect(filter);
        // Short fades in and out so each beep is crisp but doesn't click.
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(1, t + 0.005);
        g.gain.setValueAtTime(1, t + BEEP - 0.01);
        g.gain.linearRampToValueAtTime(0, t + BEEP);
        o.start(t);
        o.stop(t + BEEP + 0.01);
        t += BEEP + GAP;
      }
      t += PAUSE;
    }
    setTimeout(() => volume.disconnect(), (t - ctx.currentTime + 0.5) * 1000); // tidy up once it's played
  } catch {
    /* ignore */
  }
}

/** Live schedule tracker for the Plan: current block + countdown, with alerts at each transition. */
export function FocusTimer() {
  const plan = useStore((s) => s.plan);
  const assignments = useStore((s) => s.assignments);
  const alertsOn = useStore((s) => !!s.settings.planAlerts);
  const [, force] = useState(0);

  // Follow alert on/off changes made in other tabs.
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== ALERT_KEY || !e.newValue) return;
      const want = e.newValue.startsWith('1');
      if (want !== !!getState().settings.planAlerts) actions.setSettings({ planAlerts: want });
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  // Tick every second for a smooth countdown + boundary detection.
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const byId = useMemo(() => new Map(assignments.map((a) => [a.id, a.title])), [assignments]);
  const blocks = useMemo(
    () => (plan?.blocks ?? []).map((b) => ({ b, s: hhmmToMin(b.start) * 60, e: hhmmToMin(b.end) * 60 })),
    [plan],
  );

  const now = new Date();
  const secNow = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const active = blocks.find((x) => secNow >= x.s && secNow < x.e) ?? null;
  const upcoming = blocks.find((x) => x.s > secNow) ?? null;
  // Key transitions on the block's start time + kind, NOT its id: the plan gets
  // regenerated (new ids) on any settings change, which must not trip an alert.
  const activeSig = active ? `${active.b.start}|${active.b.kind}` : null;

  const titlesOf = (segs: { assignmentId: string }[]) => segs.map((seg) => byId.get(seg.assignmentId) ?? '…').join(' + ');
  const headOf = (b: NonNullable<typeof active>['b']): { head: string; detail: string } => {
    if (b.kind === 'break') return { head: 'Break', detail: 'Rest your eyes ☕' };
    if (b.kind === 'event') return { head: 'Event', detail: titlesOf(b.segments) };
    return { head: 'Focus', detail: titlesOf(b.segments) };
  };

  // Fire an alert whenever the active block changes (to a real block).
  const alertsRef = useRef(alertsOn);
  alertsRef.current = alertsOn;
  const activeRef = useRef(active);
  activeRef.current = active;
  const prevRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = activeSig;
    if (prev === undefined || prev === activeSig) return; // first mount / no real transition
    if (!activeSig || !alertsRef.current || !sharedAlertsAllowed()) return; // entered a gap, or alerts off (here or in another tab)
    const b = activeRef.current!.b;
    const { head, detail } = headOf(b);
    if (notifyPermission() === 'granted') {
      try {
        new Notification(`Miridian plan alert — ${head}`, { body: `${detail}\n(Turn off: Plan → Alerts)`, tag: 'miridian-focus' });
      } catch {
        /* ignore */
      }
    }
    alarm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSig]);

  const toggleAlerts = async () => {
    if (!alertsOn) {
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
  };

  if (!plan || blocks.length === 0) return null;

  let state: 'active' | 'soon' | 'done';
  let head = '';
  let detail = '';
  let remain = 0;
  let pct = 0;
  if (active) {
    state = 'active';
    ({ head, detail } = headOf(active.b));
    remain = active.e - secNow;
    pct = ((secNow - active.s) / (active.e - active.s)) * 100;
  } else if (upcoming) {
    state = 'soon';
    const { head: h, detail: d } = headOf(upcoming.b);
    head = 'Up next';
    detail = `${h === 'Focus' ? d : h} at ${fmt12(upcoming.b.start)}`;
    remain = upcoming.s - secNow;
  } else {
    state = 'done';
    head = 'All done';
    detail = 'Schedule finished for today — nice work.';
  }

  return (
    <div className={`focus-card no-print focus-${state}`} aria-live="polite">
      <div className="focus-main">
        <div className="focus-head">
          <span className="focus-kind">{head}</span>
          {state !== 'done' && <span className="focus-clock">{state === 'active' ? mmss(remain) : `in ${fmtMinutes(Math.ceil(remain / 60))}`}</span>}
        </div>
        <div className="focus-detail">{detail}</div>
        {state === 'active' && (
          <div className="focus-bar" aria-hidden>
            <i style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }} />
          </div>
        )}
      </div>
      <label className="focus-toggle" title="Alert me at each block and break">
        <input type="checkbox" checked={alertsOn} onChange={toggleAlerts} />
        Alerts
      </label>
    </div>
  );
}
