import { useMemo, useState } from 'react';
import { actions, useStore } from '../store';
import { daysBetween, dueLabel, fmt12 } from '../lib/dates';
import { chime } from '../lib/sounds';
import { taskList } from '../lib/tasks';
import type { Assignment } from '../types';

/** The "Tasks" part of the Plan's to-do list: add one, check them off, click one to edit it. */
export function PlanTasks({ onEdit }: { onEdit: (id: string) => void }) {
  const assignments = useStore((s) => s.assignments);
  const today = useStore((s) => s.today);
  const { now, later, done } = useMemo(() => taskList(assignments, today), [assignments, today]);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(''); // '' = today
  const [showLater, setShowLater] = useState(false);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    actions.add({ title: t, dueDate: due || today, type: 'task', estimatedMinutes: 0 });
    setTitle('');
    setDue('');
  };

  const row = (a: Assignment) => {
    const d = daysBetween(today, a.dueDate);
    return (
      <li key={a.id} className={`row ${a.completed ? 'done' : ''}`}>
        <input
          type="checkbox"
          className="check"
          checked={a.completed}
          onChange={() => {
            if (!a.completed) chime();
            actions.toggleComplete(a.id);
          }}
          aria-label={`Mark ${a.title} ${a.completed ? 'not complete' : 'complete'}`}
        />
        <button className="row-main" onClick={() => onEdit(a.id)} title="Edit this task">
          <span className="row-title">
            <span className="strike">{a.title}</span>
          </span>
          {!a.completed && (
            <span className="row-meta">
              <span className={`due ${d < 0 ? 'overdue' : d <= 1 ? 'soon' : ''}`}>
                {dueLabel(d)}
                {a.dueTime ? ` ${fmt12(a.dueTime)}` : ''}
              </span>
              {a.recurrenceId && <span title="Repeats">↻</span>}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <>
      <h3>Tasks{now.length + later.length > 0 && <span className="dim"> · {now.length + later.length} open</span>}</h3>
      <form className="task-add" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task…" maxLength={120} aria-label="New task" />
        {title.trim() && (
          <>
            <input type="date" value={due || today} onChange={(e) => setDue(e.target.value)} aria-label="Task due date" />
            <button className="btn small" type="submit">
              Add
            </button>
          </>
        )}
      </form>
      <ul>
        {now.length + later.length + done.length === 0 && <li className="todo-none dim">No tasks to do.</li>}
        {now.map(row)}
        {showLater && later.map(row)}
        {done.map(row)}
      </ul>
      {later.length > 0 && (
        <button className="btn small todo-later" onClick={() => setShowLater(!showLater)} aria-expanded={showLater}>
          {showLater ? 'Hide later tasks' : `Show ${later.length} due later`}
        </button>
      )}
    </>
  );
}
