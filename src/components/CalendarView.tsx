import { useMemo, useState } from 'react';
import type { Assignment } from '../types';
import { useStore } from '../store';
import { parseLocal, toISODate } from '../lib/dates';
import { TYPE_META, priorityColor, score } from '../lib/scoring';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Month calendar: every assignment / event / task shown on its own date. */
export function CalendarView({ onEdit }: { onEdit: (id: string) => void }) {
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const theme = useStore((s) => s.settings.theme);
  const daily = useStore((s) => s.settings.dailyStudyMinutes);

  const [cursor, setCursor] = useState(() => {
    const d = parseLocal(today);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  // Group items by their due date (YYYY-MM-DD), highest-priority first.
  const byDate = useMemo(() => {
    const map = new Map<string, Assignment[]>();
    for (const a of assignments) {
      if (!a.dueDate) continue;
      const list = map.get(a.dueDate);
      if (list) list.push(a);
      else map.set(a.dueDate, [a]);
    }
    for (const list of map.values()) {
      // completed sink to the bottom, then by priority
      list.sort((x, y) => Number(x.completed) - Number(y.completed) || score(y, today, daily).P - score(x, today, daily).P);
    }
    return map;
  }, [assignments, today, daily]);

  // Build the weeks grid: start on the Sunday on/before the 1st, end on the
  // Saturday on/after the last day.
  const weeks = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const start = new Date(cursor.y, cursor.m, 1 - first.getDay());
    const lastDay = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const cells = Math.ceil((first.getDay() + lastDay) / 7) * 7;
    const out: Date[][] = [];
    for (let i = 0; i < cells; i += 7) {
      out.push(Array.from({ length: 7 }, (_, j) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i + j)));
    }
    return out;
  }, [cursor]);

  const step = (delta: number) => setCursor((c) => ({ y: c.y, m: c.m + delta }));
  const goToday = () => {
    const d = parseLocal(today);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
  };
  // Normalize so e.g. month -1 wraps to the previous year.
  const shown = new Date(cursor.y, cursor.m, 1);

  return (
    <div className="calendar" data-tour="calendar">
      <div className="cal-head no-print">
        <div className="cal-nav">
          <button className="btn small" onClick={() => step(-1)} aria-label="Previous month">←</button>
          <button className="btn small" onClick={goToday}>Today</button>
          <button className="btn small" onClick={() => step(1)} aria-label="Next month">→</button>
        </div>
        <h1>{MONTHS[shown.getMonth()]} {shown.getFullYear()}</h1>
        <span className="cal-hint dim small">Chip color = priority · click to edit</span>
      </div>

      <div className="cal-weekrow" aria-hidden>
        {WEEKDAYS.map((d) => (
          <div key={d} className="cal-weekday">{d}</div>
        ))}
      </div>

      <div className="cal-grid" style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(84px, 1fr))` }}>
        {weeks.flat().map((day) => {
          const iso = toISODate(day);
          const items = byDate.get(iso) ?? [];
          const inMonth = day.getMonth() === shown.getMonth();
          const isToday = iso === today;
          return (
            <div key={iso} className={`cal-cell ${inMonth ? '' : 'other'} ${isToday ? 'today' : ''}`}>
              <div className="cal-daterow">
                <span className="cal-date">{day.getDate()}</span>
                {items.length > 0 && <span className="cal-count">{items.length}</span>}
              </div>
              <div className="cal-items">
                {items.map((a) => (
                  <button
                    key={a.id}
                    className={`cal-chip ${a.completed ? 'done' : ''}`}
                    onClick={() => onEdit(a.id)}
                    title={`${a.title} · ${TYPE_META[a.type].short}${a.dueTime ? ` · ${a.dueTime}` : ''}`}
                  >
                    <i style={{ background: a.completed ? 'var(--faint)' : priorityColor(score(a, today, daily).P, theme) }} />
                    <span className="cal-chip-t">{a.title}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
