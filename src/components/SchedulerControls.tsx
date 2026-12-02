import { actions, useStore } from '../store';

type NumKey = 'dailyStudyMinutes' | 'blockMinutes' | 'breakMinutes';

/** Scheduler inputs — lives to the left of the daily schedule; edits rebuild the plan live. */
export function SchedulerControls() {
  const settings = useStore((s) => s.settings);
  const num = (k: NumKey, lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.valueAsNumber;
    if (Number.isFinite(v)) actions.setSettings({ [k]: Math.min(Math.max(Math.round(v), lo), hi) });
  };
  return (
    <aside className="plan-scheduler no-print" data-tour="scheduler">
      <h2>[ SCHEDULER ]</h2>
      <div className="sched-field">
        <label htmlFor="p-budget">Daily study budget (min)</label>
        <input id="p-budget" type="number" min={15} max={720} step={15} value={settings.dailyStudyMinutes} onChange={num('dailyStudyMinutes', 15, 720)} />
      </div>
      <div className="sched-field">
        <label htmlFor="p-start">Study start time</label>
        <input id="p-start" type="time" value={settings.studyStartTime} onChange={(e) => e.target.value && actions.setSettings({ studyStartTime: e.target.value })} />
      </div>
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
