import { useEffect, useState } from 'react';
import { hhmmToMin } from '../lib/dates';
import { actions, useStore } from '../store';

type NumKey = 'dailyStudyMinutes' | 'blockMinutes' | 'breakMinutes';

/** Scheduler inputs — lives to the left of the daily schedule; edits rebuild the plan live. */
export function SchedulerControls() {
  const settings = useStore((s) => s.settings);
  const num = (k: NumKey, lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.valueAsNumber;
    if (Number.isFinite(v)) actions.setSettings({ [k]: Math.min(Math.max(Math.round(v), lo), hi) });
  };
  // Study window: start → end on the same day (a plan never runs past midnight).
  // The boxes keep what's being typed; it's saved once start→end is a valid window
  // (typing "10" passes through "01:00", which mustn't snap the box back).
  const savedEnd = settings.studyEndTime || '23:00';
  const [start, setStart] = useState(settings.studyStartTime);
  const [end, setEnd] = useState(savedEnd);
  useEffect(() => setStart(settings.studyStartTime), [settings.studyStartTime]);
  useEffect(() => setEnd(savedEnd), [savedEnd]);
  const bad = !!start && !!end && hhmmToMin(end) - hhmmToMin(start) < 15;
  const setWindow = (st: string, en: string) => {
    setStart(st);
    setEnd(en);
    if (st && en && hhmmToMin(en) - hhmmToMin(st) >= 15) actions.setSettings({ studyStartTime: st, studyEndTime: en });
  };
  const tidy = () => {
    // Leaving the boxes with an impossible window: put back the saved times.
    if (bad || !start || !end) {
      setStart(settings.studyStartTime);
      setEnd(savedEnd);
    }
  };
  return (
    <aside className="plan-scheduler no-print" data-tour="scheduler">
      <h2>[ SCHEDULER ]</h2>
      <div className="sched-field sched-wide">
        <label htmlFor="p-budget">Daily study budget (min)</label>
        <input id="p-budget" type="number" min={15} max={720} step={15} value={settings.dailyStudyMinutes} onChange={num('dailyStudyMinutes', 15, 720)} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-start">Study start time</label>
        <input id="p-start" type="time" value={start} onChange={(e) => setWindow(e.target.value, end)} onBlur={tidy} aria-invalid={bad} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-end">Study end time</label>
        <input id="p-end" type="time" value={end} onChange={(e) => setWindow(start, e.target.value)} onBlur={tidy} aria-invalid={bad} />
      </div>
      {bad && <p className="err" role="alert">End time must be at least 15 minutes after the start (plans stop at midnight).</p>}
      <div className="sched-field">
        <label htmlFor="p-block">Study block (min)</label>
        <input id="p-block" type="number" min={15} max={120} step={5} value={settings.blockMinutes} onChange={num('blockMinutes', 15, 120)} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-break">Break (min)</label>
        <input id="p-break" type="number" min={0} max={60} step={5} value={settings.breakMinutes} onChange={num('breakMinutes', 0, 60)} />
      </div>
      <p className="dim small">Editing these rebuilds today’s schedule.</p>
    </aside>
  );
}
