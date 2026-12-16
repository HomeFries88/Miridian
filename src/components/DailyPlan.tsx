import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, budgetRoom, MAX_BUDGET, useStore } from '../store';
import { fmt12, fmtMinutes, hhmmToMin, prettyDate } from '../lib/dates';
import { TYPE_META, priorityColor, score } from '../lib/scoring';
import { SchedulerControls } from './SchedulerControls';
import { isFinished, segDone } from '../lib/scheduler';
import { FocusTimer } from './FocusTimer';
import { WorkPicker } from './WorkPicker';
import { PlanTasks } from './PlanTasks';
import { completedOn } from '../lib/tasks';
import { chime } from '../lib/sounds';

export function DailyPlan({ onOpenMatrix, onEdit }: { onOpenMatrix: () => void; onEdit: (id: string) => void }) {
  const plan = useStore((s) => s.plan);
  const assignments = useStore((s) => s.assignments);
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now); // advances each minute, so past/now marks stay current
  const byId = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);

  const study = plan?.blocks.filter((b) => b.kind === 'study') ?? [];
  const total = study.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const doneMin = study.reduce((t, b) => t + b.segments.reduce((s, x) => s + (segDone(b, x) ? x.minutes : 0), 0), 0);

  // Today's to-do: each task in the plan with today's minutes
  const todo = useMemo(() => {
    const m = new Map<string, number>();
    const open = new Map<string, number>();
    study.forEach((b) =>
      b.segments.forEach((s) => {
        m.set(s.assignmentId, (m.get(s.assignmentId) ?? 0) + s.minutes);
        if (!segDone(b, s)) open.set(s.assignmentId, (open.get(s.assignmentId) ?? 0) + s.minutes);
      }),
    );
    return [...m.entries()]
      .map(([id, mins]) => ({ a: byId.get(id), mins, open: open.get(id) ?? 0 }))
      .filter((x): x is { a: NonNullable<typeof x.a>; mins: number; open: number } => !!x.a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, byId]);
  // (Tasks have their own part of the list — see PlanTasks.)
  const completedToday = assignments.filter((a) => a.type !== 'task' && completedOn(a, today) && !todo.some((t) => t.a.id === a.id));

  // Editing a block: which one is open, and what it could be changed to (open study
  // work, highest priority first).
  const [editing, setEditing] = useState<string | null>(null);
  // Changing one break's length: which break, and what's typed so far (applied on Enter or leaving the box).
  const [breakEdit, setBreakEditState] = useState<{ id: string; value: string } | null>(null);
  const breakRef = useRef(breakEdit); // the live value, so Enter/Escape and the blur that follows act once
  const setBreakEdit = (v: { id: string; value: string } | null) => {
    breakRef.current = v;
    setBreakEditState(v);
  };
  const commitBreak = () => {
    const cur = breakRef.current;
    if (!cur) return;
    setBreakEdit(null);
    const v = Number(cur.value);
    const b = plan?.blocks.find((x) => x.id === cur.id);
    if (!b || cur.value.trim() === '' || !Number.isFinite(v)) return;
    if (Math.round(v) !== hhmmToMin(b.end) - hhmmToMin(b.start)) actions.setBreak(cur.id, v);
  };
  useEffect(() => {
    if (!editing) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [editing]);
  const choices = useMemo(
    () =>
      assignments
        .filter((a) => !a.completed && a.type !== 'event' && a.type !== 'task')
        .map((a) => ({ a, s: score(a, today, settings.dailyStudyMinutes) }))
        .filter((x) => x.s.remaining > 0)
        .sort((x, y) => y.s.P - x.s.P || x.a.dueDate.localeCompare(y.a.dueDate))
        .map((x) => x.a),
    [assignments, today, settings.dailyStudyMinutes],
  );
  // Finished work you can still add for extra practice: most recently finished first.
  const practice = useMemo(
    () =>
      assignments
        .filter((a) => a.type !== 'event' && a.type !== 'task' && isFinished(a))
        .sort((x, y) => (y.completedAt ?? y.dueDate).localeCompare(x.completedAt ?? x.dueDate))
        .slice(0, 25),
    [assignments],
  );
  const practiceGroup = (skip?: Set<string>) => {
    const list = skip ? practice.filter((a) => !skip.has(a.id)) : practice;
    return (
      list.length > 0 && (
        <optgroup label="Finished — for more practice">
          {list.map((a) => (
            <option key={a.id} value={a.id}>
              ✓ {a.title}
            </option>
          ))}
        </optgroup>
      )
    );
  };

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

  const firstOpen = study.find((b) => !b.done && when(b) !== ' past')?.id; // (the one the tour points at)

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
          {plan?.blocks.map((b, bi) =>
            b.kind === 'break' ? (
              (() => {
                const prev = plan.blocks[bi - 1];
                const len = Math.max(hhmmToMin(b.end) - hhmmToMin(b.start), 0);
                const canEdit = when(b) !== ' past' && prev?.kind === 'study';
                const custom = prev?.kind === 'study' && prev.breakAfter !== undefined;
                return (
                  <li key={b.id} className={`brk${when(b)}${custom ? ' custom' : ''}`}>
                    <time>{fmt12(b.start)}</time>
                    <span className="brk-body">
                      {breakEdit?.id === b.id ? (
                        <span className="brk-form">
                          — break{' '}
                          <input
                            type="number"
                            min={0}
                            max={120}
                            step={5}
                            autoFocus
                            onFocus={(e) => e.target.select()} // typing replaces the old number
                            value={breakEdit.value}
                            onChange={(e) => setBreakEdit({ id: b.id, value: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitBreak();
                              if (e.key === 'Escape') setBreakEdit(null);
                            }}
                            onBlur={commitBreak}
                            aria-label={`Length of the ${fmt12(b.start)} break, in minutes`}
                          />{' '}
                          min —
                        </span>
                      ) : (
                        <span>
                          — break {len}m —{custom && <small className="brk-custom" title="You set this break's length"> set by you</small>}
                        </span>
                      )}
                      {canEdit && breakEdit?.id !== b.id && (
                        <button
                          className="brk-edit no-print"
                          onClick={() => setBreakEdit({ id: b.id, value: String(len) })}
                          aria-label={`Change the length of the ${fmt12(b.start)} break`}
                          title="Change this break's length"
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                    </span>
                  </li>
                );
              })()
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
              <li key={b.id} data-tour={b.id === firstOpen ? 'block' : undefined} className={`blk${b.done ? ' done' : ''}${when(b)}`}>
                <time>
                  {fmt12(b.start)}
                  <small>{fmt12(b.end)}</small>
                  {when(b) === ' now' && <span className="now-tag">NOW</span>}
                </time>
                <div className="blk-wrap">
                  {/* One checkbox per task: check each off as you finish it; the block is done when all are. */}
                  <div className="blk-body">
                    <span className="segs">
                      {b.segments.map((s, i) => {
                        const a = byId.get(s.assignmentId);
                        const done = segDone(b, s);
                        return (
                          <label key={`${i}-${s.assignmentId}`} className={`seg-item${done ? ' done' : ''}`}>
                            <input
                              type="checkbox"
                              className="check"
                              checked={done}
                              onChange={() => {
                                if (!done) chime();
                                actions.toggleSegment(b.id, i);
                              }}
                              aria-label={`${titleOf(s.assignmentId)}, ${fmt12(b.start)} block, done`}
                            />
                            <i style={{ background: a ? priorityColor(score(a, today, settings.dailyStudyMinutes).P, settings.theme) : '#555' }} />
                            <span className="strike">{titleOf(s.assignmentId)}</span>
                            <em>{s.minutes}m</em>
                          </label>
                        );
                      })}
                    </span>
                  </div>
                  {/* Outside the label, so clicking it never checks the block off. */}
                  {!b.done && (
                    <button
                      className={`blk-edit no-print${editing === b.id ? ' on' : ''}`}
                      onClick={() => setEditing(editing === b.id ? null : b.id)}
                      aria-expanded={editing === b.id}
                      aria-label={`Edit the ${fmt12(b.start)} block`}
                      title="Change what you'll work on in this block"
                    >
                      <Pencil size={14} />
                      <span className="blk-edit-label">Edit task</span>
                    </button>
                  )}
                  {editing === b.id && !b.done && (
                    <div className="blk-editor no-print" role="group" aria-label={`Change the ${fmt12(b.start)} block`}>
                      <span className="dim small">Tasks in this block:</span>
                      {b.segments.map((s, i) => (
                        <div key={`${i}-${s.assignmentId}`} className={`blk-editor-row${b.segments.length > 1 ? ' removable' : ''}`}>
                          <select
                            value={s.assignmentId}
                            onChange={(e) => actions.editBlock(b.id, i, e.target.value)}
                            disabled={segDone(b, s)}
                            title={segDone(b, s) ? 'Checked off — uncheck it to change it' : undefined}
                            aria-label={`Part ${i + 1} of this block`}
                          >
                            {!choices.some((a) => a.id === s.assignmentId) && !practice.some((a) => a.id === s.assignmentId) && (
                              <option value={s.assignmentId}>{titleOf(s.assignmentId)}</option>
                            )}
                            {choices.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.title}
                              </option>
                            ))}
                            {practiceGroup()}
                          </select>
                          <em>{s.minutes}m</em>
                          {b.segments.length > 1 && (
                            <button
                              className="blk-remove"
                              onClick={() => actions.removeFromBlock(b.id, i)}
                              disabled={segDone(b, s)}
                              aria-label={`Take ${titleOf(s.assignmentId)} out of this block`}
                              title={segDone(b, s) ? 'Checked off — uncheck it to remove it' : 'Take it out (its time goes to the rest of this block)'}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                      {(() => {
                        const inBlock = new Set(b.segments.filter((s) => !segDone(b, s)).map((s) => s.assignmentId));
                        const extra = choices.filter((a) => !inBlock.has(a.id));
                        const more = practiceGroup(inBlock);
                        return (
                          (extra.length > 0 || more) && (
                            <div className="blk-editor-row blk-add">
                              <select
                                value=""
                                onChange={(e) => e.target.value && actions.addToBlock(b.id, e.target.value)}
                                aria-label="Add a task to this block"
                                title="Same time slot — the block's time is split between its tasks"
                              >
                                <option value="">+ Add a task (same time slot)…</option>
                                {extra.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.title}
                                  </option>
                                ))}
                                {more}
                              </select>
                            </div>
                          )
                        );
                      })()}
                      <span className="blk-editor-foot">
                        {b.edited && <span className="dim small">Edited — later blocks re-plan around it.</span>}
                        <button className="btn small" onClick={() => setEditing(null)}>
                          Done
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              </li>
            ),
          )}
        </ol>
        </div>

        <section className="todo" data-tour="todo">
          <h2>[ TO-DO ]</h2>
          <PlanTasks onEdit={onEdit} />
          <h3>Today's study</h3>
          <ul>
            {todo.length === 0 && completedToday.length === 0 && <li className="todo-none dim">No study planned today.</li>}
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
                      <span className="dim">{a.completed ? 'extra practice' : `${fmtMinutes(Math.max(s.remaining - open, 0))} left after today`}</span>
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

/** The little pencil on things you can change. */
function Pencil({ size }: { size: number }) {
  return (
    <svg className="pencil" viewBox="0 0 16 16" width={size} height={size} aria-hidden>
      <path d="M11.3 1.7a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L5.6 13.4 1.8 14.2l.8-3.8z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9.8 3.2l3 3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
