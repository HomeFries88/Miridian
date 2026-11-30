import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, useStore } from '../store';
import { fmt12, fmtMinutes, hhmmToMin } from '../lib/dates';
import { notifyPermission, notifySupported, requestNotify } from '../lib/notify';

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (sec: number) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;

/** A short beep via Web Audio (no asset needed). */
function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    o.connect(g);
    g.connect(ctx.destination);
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.start(t);
    o.stop(t + 0.52);
    o.onended = () => ctx.close();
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
    if (!activeSig || !alertsRef.current) return; // entered a gap, or alerts off
    const b = activeRef.current!.b;
    const { head, detail } = headOf(b);
    if (notifyPermission() === 'granted') {
      try {
        new Notification(`Miridian — ${head}`, { body: detail, tag: 'miridian-focus' });
      } catch {
        /* ignore */
      }
    }
    beep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSig]);

  const toggleAlerts = async () => {
    if (!alertsOn) {
      const ok = notifySupported() ? await requestNotify() : false;
      actions.setSettings({ planAlerts: true });
      actions.toast(ok ? 'Plan alerts on — a nudge at each block.' : 'Plan alerts on (allow notifications for pop-ups too).');
    } else {
      actions.setSettings({ planAlerts: false });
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
