import { useMemo } from 'react';
import { actions, useStore } from '../store';
import { fmtMinutes, parseLocal } from '../lib/dates';
import { score } from '../lib/scoring';

/**
 * "Work on" (the column between the Scheduler and the schedule): choose which assignments today's plan uses. Nothing checked = Miridian
 * picks by priority (the usual plan). Checking some gives the day's budget to just those.
 */
export function WorkPicker() {
  const assignments = useStore((s) => s.assignments);
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const picks = useStore((s) => s.plan?.picks);
  const chosen = useMemo(() => new Set(picks ?? []), [picks]);

  // Open study work (not events or 0-minute tasks), highest priority first.
  const rows = useMemo(
    () =>
      assignments
        .filter((a) => !a.completed && a.type !== 'event' && a.type !== 'task')
        .map((a) => ({ a, s: score(a, today, settings.dailyStudyMinutes) }))
        .filter((x) => x.s.remaining > 0)
        .sort((x, y) => y.s.P - x.s.P || x.a.dueDate.localeCompare(y.a.dueDate)),
    [assignments, today, settings.dailyStudyMinutes],
  );

  const toggle = (id: string) => {
    const next = chosen.has(id) ? [...chosen].filter((x) => x !== id) : [...chosen, id];
    actions.setPicks(next);
  };

  return (
    <aside className="work-pick no-print" data-tour="work" aria-label="Choose what to work on">
      <h2>[ WORK ON ]</h2>
      <p className="dim small">
        {chosen.size ? `Only what you checked (${chosen.size}).` : 'Check what you want to do today — or leave it to Miridian.'}
      </p>
      {chosen.size > 0 && (
        <button className="btn small" onClick={() => actions.setPicks(undefined)}>
          Let Miridian pick
        </button>
      )}
      {rows.length === 0 ? (
        <p className="dim small">No open assignments.</p>
      ) : (
        <ul>
          {rows.map(({ a, s }) => (
            <li key={a.id}>
              <label className={chosen.has(a.id) ? 'on' : ''}>
                <input type="checkbox" className="check" checked={chosen.has(a.id)} onChange={() => toggle(a.id)} />
                <span className="wp-main">
                  <span className="wp-title">{a.title}</span>
                  <span className="wp-meta">
                    {a.dueDate === today ? 'due today' : `due ${parseLocal(a.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`} · {fmtMinutes(s.remaining)} left
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
