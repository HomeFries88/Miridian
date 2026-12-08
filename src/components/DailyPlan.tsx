import { useMemo } from 'react';
import { actions, budgetRoom, MAX_BUDGET, useStore } from '../store';
import { fmt12, fmtMinutes, hhmmToMin, prettyDate } from '../lib/dates';
import { TYPE_META, priorityColor, score } from '../lib/scoring';
import { SchedulerControls } from './SchedulerControls';
import { FocusTimer } from './FocusTimer';
import { WorkPicker } from './WorkPicker';
import { chime } from '../lib/sounds';

export function DailyPlan({ onOpenMatrix }: { onOpenMatrix: () => void }) {
  const plan = useStore((s) => s.plan);
  const assignments = useStore((s) => s.assignments);
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now); // advances each minute, so past/now marks stay current
  const byId = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);

  const study = plan?.blocks.filter((b) => b.kind === 'study') ?? [];
  const total = study.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const doneMin = study.filter((b) => b.done).reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);

  // Today's to-do: each task in the plan with today's minutes
  const todo = useMemo(() => {
    const m = new Map<string, number>();
    const open = new Map<string, number>();
    study.forEach((b) =>
      b.segments.forEach((s) => {
        m.set(s.assignmentId, (m.get(s.assignmentId) ?? 0) + s.minutes);
        if (!b.done) open.set(s.assignmentId, (open.get(s.assignmentId) ?? 0) + s.minutes);
      }),
    );
    return [...m.entries()]
      .map(([id, mins]) => ({ a: byId.get(id), mins, open: open.get(id) ?? 0 }))
      .filter((x): x is { a: NonNullable<typeof x.a>; mins: number; open: number } => !!x.a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, byId]);
  const completedToday = assignments.filter((a) => a.completed && a.completedAt?.slice(0, 10) === today && !todo.some((t) => t.a.id === a.id));

  // Where each block sits relative to the clock: finished, running now, or still to come.
  const d = new Date(now);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const when = (b: { start: string; end: string }) => {
    const s = hhmmToMin(b.start);
    let e = hhmmToMin(b.end);
    if (e <= s) e = 24 * 60;
    return nowMin >= e ? ' past' : nowMin >= s ? ' now' : '';
  };

  // "Add to budget": how much of the overload would really fit before the study end time.
  const room = useMemo(() => budgetRoom(), [plan, settings, assignments, now]); // eslint-disable-line react-hooks/exhaustive-deps

  const titleOf = (id: string) => byId.get(id)?.title ?? 'Deleted assignment';

  return (
    <div className="plan-window">
      <div className="plan-head">
        <div>
          <h1>Daily Action Plan</h1>
          <p className="dim">
            {prettyDate(today)} · {fmtMinutes(total)} planned in {study.length} block{study.length === 1 ? '' : 's'}
            {doneMin > 0 && <> · {fmtMinutes(doneMin)} done</>}
          </p>
        </div>
        <div className="plan-actions no-print">
          {plan?.locked && <span className="lock" title="Plan is locked because you've started it">● LOCKED</span>}
          <button className="btn" onClick={() => actions.regenerate()}>
            ↻ Regenerate
          </button>
        </div>
      </div>
      <div className="meter no-print" aria-hidden>
        <i style={{ width: `${total ? (doneMin / total) * 100 : 0}%` }} />
      </div>

      {/* The Up next card and overload notice live in the middle column, so when the budget
          changes they can grow, shrink or vanish without moving the Scheduler beside them. */}
      <div className="plan-grid">
        {/* Left to right: set the times → choose the work → do it. */}
        <SchedulerControls />
        <WorkPicker />
        <div className="plan-main">
          <FocusTimer />

          {plan && plan.overloadMinutes > 0 && (
            <div className="overload no-print" role="status">
              <b>OVERLOAD · {fmtMinutes(plan.overloadMinutes)} over</b>
              <span>
                Didn't fit today:{' '}
                {plan.overload.map((o, i) => (
                  <span key={o.assignmentId}>
                    {i > 0 && ', '}
                    {titleOf(o.assignmentId)} {o.minutes}m
                  </span>
                ))}
              </span>
              {(plan.windowCut || (room.fits < room.overload && settings.dailyStudyMinutes + room.fits < MAX_BUDGET)) && (
                <span className="dim">Your study time ends at {fmt12(settings.studyEndTime || '23:00')} — change it in the Scheduler.</span>
              )}
              <span className="ov-actions">
                {/* Adds only the time that fits before the study end time (none fits → not offered). */}
                {room.fits > 0 && (
                  <button className="btn small" onClick={() => actions.addOverloadToBudget()} title="Raise today's study budget by the time that fits">
                    + Add {fmtMinutes(room.fits)} to plan
                  </button>
                )}
                <button className="btn small" onClick={onOpenMatrix}>
                  Open matrix
                </button>
              </span>
            </div>
          )}
        <ol className="timeline" aria-label="Schedule" data-tour="timeline">
          {(!plan || plan.blocks.length === 0) && (
            <li className="empty">
              <p>Nothing scheduled.</p>
              <p className="dim">
                {plan?.windowCut
                  ? `Your study time for today ended at ${fmt12(settings.studyEndTime || '23:00')}. Change the end time in the Scheduler to keep going.`
                  : assignments.some((a) => !a.completed)
                    ? 'All remaining work is logged. Mark tasks done, or add new ones.'
                    : 'Add assignments in the Matrix window to build a plan.'}
              </p>
              <button className="btn" onClick={onOpenMatrix}>
                Go to matrix
              </button>
            </li>
          )}
          {plan?.blocks.map((b) =>
            b.kind === 'break' ? (
              <li key={b.id} className={`brk${when(b)}`}>
                <time>{fmt12(b.start)}</time>
                <span>— break {settings.breakMinutes}m —</span>
              </li>
            ) : b.kind === 'event' ? (
              <li key={b.id} className={`evt${when(b)}`}>
                <time>
                  {fmt12(b.start)}
                  <small>{fmt12(b.end)}</small>
                </time>
                <span className="evt-body">
                  <span className="evt-tag">EVENT</span>
                  <span className="evt-title">{titleOf(b.segments[0]?.assignmentId ?? '')}</span>
                </span>
              </li>
            ) : (
              <li key={b.id} className={`blk${b.done ? ' done' : ''}${when(b)}`}>
                <time>
                  {fmt12(b.start)}
                  <small>{fmt12(b.end)}</small>
                  {when(b) === ' now' && <span className="now-tag">NOW</span>}
                </time>
                <label className="blk-body">
                  <input type="checkbox" className="check" checked={b.done} onChange={() => { if (!b.done) chime(); actions.toggleBlock(b.id); }} aria-label={`Block ${fmt12(b.start)} done`} />
                  <span className="segs">
                    {b.segments.map((s) => {
                      const a = byId.get(s.assignmentId);
                      return (
                        <span key={s.assignmentId} className="seg-item">
                          <i style={{ background: a ? priorityColor(score(a, today, settings.dailyStudyMinutes).P, settings.theme) : '#555' }} />
                          <span className="strike">{titleOf(s.assignmentId)}</span>
                          <em>{s.minutes}m</em>
                        </span>
                      );
                    })}
                  </span>
                </label>
              </li>
            ),
          )}
        </ol>
        </div>

        <section className="todo">
          <h2>[ TODAY'S TO-DO ]</h2>
          <ul>
            {todo.length === 0 && completedToday.length === 0 && <li className="empty dim">Nothing on today's list.</li>}
            {todo.map(({ a, mins, open }) => {
              const s = score(a, today, settings.dailyStudyMinutes);
              return (
                <li key={a.id} className={`row ${a.completed ? 'done' : ''}`}>
                  <input type="checkbox" className="check" checked={a.completed} onChange={() => { if (!a.completed) chime(); actions.toggleComplete(a.id); }} aria-label={`Mark ${a.title} complete`} />
                  <span className="todo-main">
                    <span className="row-title">
                      <span className="strike">{a.title}</span>
                    </span>
                    <span className="row-meta">
                      <span className={`tag tag-${a.type}`}>{TYPE_META[a.type].short}</span>
                      <span>{fmtMinutes(mins)} today</span>
                      <span className="dim">{fmtMinutes(Math.max(s.remaining - open, 0))} left after today</span>
                    </span>
                  </span>
                </li>
              );
            })}
            {completedToday.map((a) => (
              <li key={a.id} className="row done">
                <input type="checkbox" className="check" checked onChange={() => actions.toggleComplete(a.id)} aria-label={`Mark ${a.title} not complete`} />
                <span className="todo-main">
                  <span className="row-title">
                    <span className="strike">{a.title}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
