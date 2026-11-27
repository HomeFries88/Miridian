import { useState } from 'react';
import { actions, useStore } from '../store';
import { score } from '../lib/scoring';

/**
 * At-a-glance "what needs attention now" bar. Shows only when something is
 * overdue or due today; lists those items as chips you can click (opens) or
 * hover (highlights the dot). Dismissible for the session.
 */
export function DueSoon({ onOpen }: { onOpen: (id: string) => void }) {
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now);
  const daily = useStore((s) => s.settings.dailyStudyMinutes);
  const [dismissed, setDismissed] = useState(false);

  // Events are fixed commitments (shown on the plan), not actionable work — never "overdue".
  const active = assignments.filter((a) => !a.completed && a.type !== 'event').map((a) => ({ a, s: score(a, today, daily, now) }));
  const overdue = active.filter((x) => x.s.dd < 0).sort((p, q) => p.s.dd - q.s.dd);
  const dueToday = active.filter((x) => x.s.dd >= 0 && x.s.d === 0).sort((p, q) => p.s.dd - q.s.dd);
  const tomorrow = active.filter((x) => x.s.d === 1).length;

  if (dismissed || overdue.length + dueToday.length === 0) return null;

  const items = [...overdue, ...dueToday];
  return (
    <div className="due-soon no-print" role="status">
      <span className="due-soon-label">⏰ Due soon</span>
      {overdue.length > 0 && <span className="due-pill overdue">{overdue.length} overdue</span>}
      {dueToday.length > 0 && <span className="due-pill today">{dueToday.length} today</span>}
      {tomorrow > 0 && <span className="due-pill">{tomorrow} tomorrow</span>}
      <span className="due-items">
        {items.slice(0, 6).map(({ a, s }) => (
          <button
            key={a.id}
            className={`due-chip ${s.dd < 0 ? 'is-overdue' : ''}`}
            onMouseEnter={() => actions.hover(a.id)}
            onMouseLeave={() => actions.hover(null)}
            onFocus={() => actions.hover(a.id)}
            onBlur={() => actions.hover(null)}
            onClick={() => { actions.hover(null); onOpen(a.id); }}
            title={a.title}
          >
            {a.title}
          </button>
        ))}
        {items.length > 6 && <span className="dim small">+{items.length - 6} more</span>}
      </span>
      <button className="x" onClick={() => setDismissed(true)} aria-label="Dismiss">×</button>
    </div>
  );
}
