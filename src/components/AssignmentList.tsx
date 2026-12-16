import { forwardRef, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { emitMoment, searchStars } from '../lib/moments';
import { actions, useStore } from '../store';
import { dueLabel, fmtMinutes } from '../lib/dates';
import { TYPE_META, priorityColor, score } from '../lib/scoring';
import { freqLabel } from '../lib/recurrence';
import type { Assignment } from '../types';

type Row = { a: Assignment; s: ReturnType<typeof score> };
const OPEN_KEY = 'eisen.recurOpen';

type Sort = 'priority' | 'due' | 'created';
type Filter = 'active' | 'completed' | 'all';

export const AssignmentList = forwardRef<HTMLInputElement, { onEdit: (id: string) => void }>(function AssignmentList({ onEdit }, searchRef) {
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const now = useStore((s) => s.now);
  const daily = useStore((s) => s.settings.dailyStudyMinutes);
  const theme = useStore((s) => s.settings.theme);
  const hoverId = useStore((s) => s.hoverId);
  const listRef = useRef<HTMLUListElement>(null);
  const [q, setQ] = useState('');

  // When a matrix dot is hovered, bring its row into view (no-op if already visible).
  useEffect(() => {
    if (!hoverId) return;
    listRef.current?.querySelector(`[data-hid="${hoverId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hoverId]);
  const dq = useDeferredValue(q);
  const [sort, setSort] = useState<Sort>('priority');
  const [filter, setFilter] = useState<Filter>('active');

  const rows = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    return assignments
      .map((a) => ({ a, s: score(a, today, daily, now) }))
      .filter(({ a }) => (filter === 'all' ? true : filter === 'active' ? !a.completed : a.completed))
      .filter(({ a }) => !needle || a.title.toLowerCase().includes(needle))
      .sort((x, y) => {
        if (x.a.completed !== y.a.completed) return x.a.completed ? 1 : -1;
        if (sort === 'priority') return y.s.P - x.s.P;
        if (sort === 'due') return x.a.dueDate.localeCompare(y.a.dueDate);
        return y.a.createdAt.localeCompare(x.a.createdAt);
      });
  }, [assignments, today, now, daily, dq, sort, filter]);

  // Looked something up (and stopped typing): the bat goes and finds it.
  const found = useRef(rows);
  found.current = rows;
  useEffect(() => {
    if (dq.trim().length < 2) return;
    const t = setTimeout(() => emitMoment(searchStars(found.current.length), found.current.map((x) => x.a.id)), 800);
    return () => clearTimeout(t);
  }, [dq]);

  // Repeating series fold up into their own section so they don't flood the list.
  // An occurrence that's due today or overdue also stays in the main list, so nothing urgent hides.
  const seriesSize = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of assignments) if (a.recurrenceId) m.set(a.recurrenceId, (m.get(a.recurrenceId) ?? 0) + 1);
    return m;
  }, [assignments]);
  const inSeries = (a: Assignment) => !!a.recurrenceId && (seriesSize.get(a.recurrenceId) ?? 0) > 1;
  const main = rows.filter((x) => !inSeries(x.a) || (!x.a.completed && x.s.d <= 0));
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const x of rows) {
      if (!inSeries(x.a)) continue;
      const g = m.get(x.a.recurrenceId!);
      if (g) g.push(x);
      else m.set(x.a.recurrenceId!, [x]);
    }
    return [...m].map(([rid, list]) => {
      list.sort((x, y) => x.a.dueDate.localeCompare(y.a.dueDate) || (x.a.dueTime ?? '').localeCompare(y.a.dueTime ?? ''));
      const all = assignments.filter((a) => a.recurrenceId === rid);
      const next = list.find((x) => !x.a.completed && x.s.d >= 0) ?? list.find((x) => !x.a.completed) ?? list[list.length - 1];
      return { rid, list, next, done: all.filter((a) => a.completed).length };
    }).sort((x, y) => x.next.a.dueDate.localeCompare(y.next.a.dueDate) || x.next.a.title.localeCompare(y.next.a.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, seriesSize, assignments, today]);
  const [secOpen, setSecOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleSec = () => {
    setSecOpen((o) => {
      try {
        localStorage.setItem(OPEN_KEY, o ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !o;
    });
  };
  const [openSeries, setOpenSeries] = useState<Set<string>>(() => new Set());
  const toggleSeries = (rid: string) =>
    setOpenSeries((cur) => {
      const n = new Set(cur);
      if (n.has(rid)) n.delete(rid);
      else n.add(rid);
      return n;
    });
  const searching = dq.trim() !== '';

  const renderRow = ({ a, s }: Row) => {
    const pct = Math.min(100, (a.minutesLogged / Math.max(a.estimatedMinutes, 1)) * 100);
    // Tasks have no minutes, so "all time logged" is always true — the checkbox is enough.
    const readyToFinish = !a.completed && s.remaining === 0 && a.type !== 'task';
    return (
      <li
        key={a.id}
        data-hid={a.id}
        className={`row ${a.completed ? 'done' : ''} ${a.id === hoverId ? 'is-hot' : ''}`}
        onMouseEnter={() => actions.hover(a.id)}
        onMouseLeave={() => actions.hover(null)}
        onFocus={() => actions.hover(a.id)}
        onBlur={() => actions.hover(null)}
      >
        <input
          type="checkbox"
          className="check"
          checked={a.completed}
          onChange={() => actions.toggleComplete(a.id)}
          aria-label={`Mark ${a.title} ${a.completed ? 'not complete' : 'complete'}`}
        />
        <button className="row-main" onClick={() => { actions.hover(null); onEdit(a.id); }} title={a.title}>
          <span className="row-title">
            <span className="strike">{a.title}</span>
          </span>
          <span className="row-meta">
            <span className={`tag tag-${a.type}`}>{TYPE_META[a.type].short}</span>
            {inSeries(a) && <span className="recur-mark" title="Repeats">↻</span>}
            <span className={`due ${s.d < 0 ? 'overdue' : s.d <= 1 ? 'soon' : ''}`}>{dueLabel(s.d)}</span>
            {a.type !== 'task' && <span className="mins">{fmtMinutes(s.remaining)} left</span>}
          </span>
          <span className="bars">
            <span className="pbar" title={`Priority ${s.P.toFixed(1)}`}>
              <i style={{ width: `${s.P * 10}%`, background: priorityColor(s.P, theme) }} />
            </span>
            <span className="progress" title={`${a.minutesLogged} of ${a.estimatedMinutes} min logged`}>
              <i style={{ width: `${pct}%` }} />
            </span>
          </span>
        </button>
        {readyToFinish && (
          <button className="chip done-q" onClick={() => actions.toggleComplete(a.id)}>
            Done?
          </button>
        )}
      </li>
    );
  };

  const counts = {
    active: assignments.filter((a) => !a.completed).length,
    completed: assignments.filter((a) => a.completed).length,
  };

  return (
    <div className="list">
      <div className="list-tools">
        <input
          ref={searchRef}
          className="search"
          type="search"
          placeholder="Search assignment…  ( / )"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search assignments"
        />
        <div className="list-filters">
          <div className="seg" role="group" aria-label="Filter">
            {(['active', 'completed', 'all'] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                {f === 'all' ? 'All' : f === 'active' ? `Active ${counts.active}` : `Done ${counts.completed}`}
              </button>
            ))}
          </div>
          <label className="sort">
            <span className="sr">Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
              <option value="priority">Sort: priority</option>
              <option value="due">Sort: due date</option>
              <option value="created">Sort: newest</option>
            </select>
          </label>
        </div>
      </div>
      <ul className="rows" ref={listRef}>
        {main.length === 0 && groups.length === 0 && (
          <li className="empty">{assignments.length === 0 ? 'No assignments yet. Add one above.' : q ? `No match for “${q}”.` : 'Nothing here.'}</li>
        )}
        {main.map(renderRow)}
        {groups.length > 0 && (
          <li className="recur-sec">
            <button className="recur-head" onClick={toggleSec} aria-expanded={secOpen || searching}>
              <span className="chev" aria-hidden>{secOpen || searching ? '▾' : '▸'}</span>
              <span>↻ Recurring</span>
              <span className="dim">
                {groups.length} series · {groups.reduce((t, g) => t + g.list.length, 0)} item{groups.reduce((t, g) => t + g.list.length, 0) === 1 ? '' : 's'}
              </span>
            </button>
            {(secOpen || searching) && (
              <ul className="recur-groups">
                {groups.map((g) => {
                  const open = openSeries.has(g.rid) || searching;
                  const a = g.next.a;
                  const how = a.repeat ? freqLabel(a.repeat) : `${seriesSize.get(g.rid)} times`;
                  return (
                    <li key={g.rid} className="recur-group">
                      <button className="recur-series" onClick={() => toggleSeries(g.rid)} aria-expanded={open}>
                        <span className="chev" aria-hidden>{open ? '▾' : '▸'}</span>
                        <span className="recur-title">{a.title}</span>
                        <span className="recur-info">
                          {how} · {g.next.a.completed ? 'all done' : `next ${dueLabel(g.next.s.d)}`}
                          {g.done > 0 && ` · ${g.done} done`}
                        </span>
                      </button>
                      {open && <ul className="rows recur-rows">{g.list.map(renderRow)}</ul>}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        )}
      </ul>
    </div>
  );
});
