import { useEffect, useRef, useState } from 'react';
import { hhmmToMin } from '../lib/dates';
import { actions, useStore } from '../store';

type NumKey = 'dailyStudyMinutes' | 'blockMinutes' | 'breakMinutes';

/** Scheduler inputs — lives to the left of the daily schedule; edits rebuild the plan live. */
export function SchedulerControls() {
  const settings = useStore((s) => s.settings);
  // Number boxes also wait until you pause (or leave the box / press Enter): typing "20"
  // over "10" passes through "2", which mid-break would already end the break.
  const [draft, setDraft] = useState<Partial<Record<NumKey, string>>>({});
  const numTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const numLatest = useRef<{ k: NumKey; v: number; lo: number; hi: number } | null>(null);
  const commitNum = () => {
    clearTimeout(numTimer.current);
    const n = numLatest.current;
    numLatest.current = null;
    if (n && Number.isFinite(n.v)) actions.setSettings({ [n.k]: Math.min(Math.max(Math.round(n.v), n.lo), n.hi) });
    setDraft({});
  };
  useEffect(() => () => clearTimeout(numTimer.current), []);
  const num = (k: NumKey, lo: number, hi: number) => ({
    value: draft[k] ?? settings[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      if (numLatest.current && numLatest.current.k !== k) commitNum(); // moved on to another box
      setDraft((d) => ({ ...d, [k]: e.target.value }));
      numLatest.current = { k, v: e.target.valueAsNumber, lo, hi };
      clearTimeout(numTimer.current);
      if (Number.isFinite(e.target.valueAsNumber)) numTimer.current = setTimeout(commitNum, 900);
    },
    onBlur: commitNum,
    onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && commitNum(),
  });
  // Study window: start → end on the same day (a plan never runs past midnight).
  // The boxes keep what's being typed, and the new window is applied only once you
  // pause (or leave the box). Typing "5:20" passes through "5:00" — which would already
  // cut into the running block — so half-typed times must never reach the plan.
  const savedEnd = settings.studyEndTime || '23:00';
  const [start, setStart] = useState(settings.studyStartTime);
  const [end, setEnd] = useState(savedEnd);
  useEffect(() => setStart(settings.studyStartTime), [settings.studyStartTime]);
  useEffect(() => setEnd(savedEnd), [savedEnd]);
  const bad = !!start && !!end && hhmmToMin(end) - hhmmToMin(start) < 15;
  const valid = (st: string, en: string) => !!st && !!en && hhmmToMin(en) - hhmmToMin(st) >= 15;
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ start, end });
  latest.current = { start, end };
  const commit = () => {
    clearTimeout(pending.current);
    pending.current = undefined;
    const { start: st, end: en } = latest.current;
    if (valid(st, en) && (st !== settings.studyStartTime || en !== savedEnd)) actions.setSettings({ studyStartTime: st, studyEndTime: en });
  };
  useEffect(() => () => clearTimeout(pending.current), []);
  const setWindow = (st: string, en: string) => {
    setStart(st);
    setEnd(en);
    latest.current = { start: st, end: en };
    clearTimeout(pending.current);
    if (valid(st, en)) pending.current = setTimeout(commit, 1200);
  };
  const tidy = () => {
    if (valid(start, end)) return commit(); // leaving the box applies it right away
    // Leaving the boxes with an impossible window: put back the saved times.
    clearTimeout(pending.current);
    setStart(settings.studyStartTime);
    setEnd(savedEnd);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') commit();
  };
  return (
    <aside className="plan-scheduler no-print" data-tour="scheduler">
      <h2>[ SCHEDULER ]</h2>
      <div className="sched-field sched-wide">
        <label htmlFor="p-budget">Daily study budget (min)</label>
        <input id="p-budget" type="number" min={15} max={720} step={15} {...num('dailyStudyMinutes', 15, 720)} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-start">Study start time</label>
        <input id="p-start" type="time" value={start} onChange={(e) => setWindow(e.target.value, end)} onBlur={tidy} onKeyDown={onKey} aria-invalid={bad} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-end">Study end time</label>
        <input id="p-end" type="time" value={end} onChange={(e) => setWindow(start, e.target.value)} onBlur={tidy} onKeyDown={onKey} aria-invalid={bad} />
      </div>
      {bad && <p className="err" role="alert">End time must be at least 15 minutes after the start (plans stop at midnight).</p>}
      <div className="sched-field">
        <label htmlFor="p-block">Study block (min)</label>
        <input id="p-block" type="number" min={15} max={120} step={5} {...num('blockMinutes', 15, 120)} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-break">Break (min)</label>
        <input id="p-break" type="number" min={0} max={60} step={5} {...num('breakMinutes', 0, 60)} />
      </div>
      <p className="dim small">Editing these rebuilds today’s schedule.</p>
    </aside>
  );
}
