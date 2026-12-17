import { useMemo, type ReactNode } from 'react';
import { useStore } from '../store';
import { dueLabel, fmt12, fmtMinutes, hhmmToMin, prettyDate } from '../lib/dates';
import { QUADRANT_META, TYPE_META, linesOf, priorityColor, score } from '../lib/scoring';
import { completedOn } from '../lib/tasks';
import type { Quadrant } from '../types';
import { Flame, useStreak } from './Streak';

export type Win = 'home' | 'matrix' | 'plan' | 'calendar' | 'feedback';

const greeting = (h: number) => (h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

/** Home (key 1): a glance at what's due, today's plan, and the way into everything else. */
export function HomeView({
  onGo,
  onEdit,
  onNew,
  onTour,
  community,
}: {
  onGo: (w: Win) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onTour: () => void;
  community?: ReactNode; // the live "online / people / tracked" stats, shown here on phones instead of the top bar
}) {
  const assignments = useStore((s) => s.assignments);
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now);
  const plan = useStore((s) => s.plan);
  const streak = useStreak();

  const open = useMemo(
    () =>
      assignments
        .filter((a) => !a.completed && a.type !== 'event')
        .map((a) => ({ a, s: score(a, today, settings.dailyStudyMinutes, now, linesOf(settings)) }))
        .sort((x, y) => x.s.dd - y.s.dd),
    [assignments, today, settings, now],
  );
  const overdue = open.filter((x) => x.s.dd < 0).length;
  const dueToday = open.filter((x) => x.s.dd >= 0 && x.s.d === 0).length;
  const thisWeek = open.filter((x) => x.s.d >= 1 && x.s.d <= 7).length;
  const doneToday = assignments.filter((a) => completedOn(a, today)).length;
  const quads = (['do', 'plan', 'quick', 'later'] as Quadrant[]).map((q) => ({ q, n: open.filter((x) => x.s.quadrant === q).length }));

  // Today's plan at a glance
  const study = plan?.blocks.filter((b) => b.kind === 'study') ?? [];
  const planned = study.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const d = new Date(now);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const next = study.find((b) => !b.done && hhmmToMin(b.end) > nowMin);
  const titleOf = (id: string) => assignments.find((a) => a.id === id)?.title ?? '…';
  const nextLine = next
    ? `${hhmmToMin(next.start) <= nowMin ? 'Now' : fmt12(next.start)} · ${next.segments.map((s) => titleOf(s.assignmentId)).join(' + ')}`
    : study.length
      ? 'All of today’s blocks are done — nice work.'
      : 'Nothing scheduled today.';

  return (
    <div className="home-window">
      <div className="plan-head">
        <div>
          <h1>{greeting(d.getHours())}</h1>
          <p className="dim">{prettyDate(today)}</p>
          {community && <div className="home-community">{community}</div>}
        </div>
        <div className="plan-actions no-print">
          <button className="btn" onClick={onTour} data-tour="replay">
            ▶ Take the tour
          </button>
          <button className="btn primary" onClick={onNew}>
            + New assignment <kbd>N</kbd>
          </button>
        </div>
      </div>

      <div className="home-stats" data-tour="stats">
        <button className={`home-stat ${overdue ? 'alert' : ''}`} onClick={() => onGo('matrix')}>
          <b>{overdue}</b>
          <span>overdue</span>
        </button>
        <button className="home-stat" onClick={() => onGo('matrix')}>
          <b>{dueToday}</b>
          <span>due today</span>
        </button>
        <button className="home-stat" onClick={() => onGo('calendar')}>
          <b>{thisWeek}</b>
          <span>due this week</span>
        </button>
        <div className="home-stat">
          <b>{doneToday}</b>
          <span>done today</span>
        </div>
        <div className="home-stat streak" data-tour="streak" title={`Your best: ${streak.best} day${streak.best === 1 ? '' : 's'} in a row`}>
          <b>
            <Flame size={26} out={!streak.days} />
            {streak.days}
          </b>
          <span>
            day streak{streak.best > streak.days && <i> · best {streak.best}</i>}
          </span>
        </div>
      </div>

      <div className="home-grid">
        <section className="home-card">
          <h2>[ TODAY’S PLAN ]</h2>
          <p className="home-next">{nextLine}</p>
          <p className="dim small">
            {fmtMinutes(planned)} planned in {study.length} block{study.length === 1 ? '' : 's'} · {study.filter((b) => b.done).length} done
          </p>
          <button className="btn" onClick={() => onGo('plan')}>
            Open plan <kbd>3</kbd>
          </button>
        </section>

        <section className="home-card">
          <h2>[ COMING UP ]</h2>
          {open.length === 0 ? (
            <p className="dim">Nothing due. Add an assignment to get started.</p>
          ) : (
            <ul className="home-list">
              {open.slice(0, 6).map(({ a, s }) => (
                <li key={a.id}>
                  <button className="home-row" onClick={() => onEdit(a.id)}>
                    <i style={{ background: priorityColor(s.P, settings.theme) }} aria-hidden />
                    <span className="home-row-title">{a.title}</span>
                    <span className={`tag tag-${a.type}`}>{TYPE_META[a.type].short}</span>
                    <span className={`home-due ${s.dd < 0 ? 'late' : ''}`}>{dueLabel(s.d)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="home-card">
          <h2>[ MATRIX ]</h2>
          <div className="home-quads">
            {quads.map(({ q, n }) => (
              <button key={q} className={`home-quad q-${q}`} onClick={() => onGo('matrix')}>
                <b>{n}</b>
                <span>{QUADRANT_META[q].label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="home-card">
          <h2>[ WINDOWS ]</h2>
          <div className="home-links">
            <button className="btn" onClick={() => onGo('matrix')}>Matrix <kbd>2</kbd></button>
            <button className="btn" onClick={() => onGo('plan')}>Plan <kbd>3</kbd></button>
            <button className="btn" onClick={() => onGo('calendar')}>Calendar <kbd>4</kbd></button>
            <button className="btn" onClick={() => onGo('feedback')}>Feedback <kbd>5</kbd></button>
          </div>
        </section>
      </div>
    </div>
  );
}
