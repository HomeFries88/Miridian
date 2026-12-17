import { useEffect, useRef, useState } from 'react';
import { actions, useStore } from '../store';
import { FormFields, ScorePreview, validate, type FormValues } from './AssignmentForm';
import { freqLabel } from '../lib/recurrence';

/** `focusFirst`: start on the first control, not the first text box (so a phone's keyboard doesn't pop up). */
export function Modal(props: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; className?: string; focusFirst?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = box.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter(
        (x) => !x.hasAttribute('disabled'),
      );
    ((!props.focusFirst && focusables().find((x) => x.tagName === 'INPUT')) || focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        props.onClose();
      }
      if (e.key === 'Tab') {
        const f = focusables();
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.wide ? 'wide' : ''} ${props.className ?? ''}`} role="dialog" aria-modal="true" aria-label={props.title} ref={box}>
        <header className="panel-head">
          <h2>[ {props.title} ]</h2>
          <button className="x" onClick={props.onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="modal-body">{props.children}</div>
      </div>
    </div>
  );
}

export function EditModal({ id, onClose }: { id: string; onClose: () => void }) {
  const a = useStore((s) => s.assignments.find((x) => x.id === id));
  const seriesCount = useStore((s) => (a?.recurrenceId ? s.assignments.filter((x) => x.recurrenceId === a.recurrenceId).length : 0));
  const [v, setV] = useState<FormValues | null>(
    a ? { title: a.title, dueDate: a.dueDate, dueTime: a.dueTime ?? '', type: a.type, estimatedMinutes: a.estimatedMinutes, importanceBoost: a.importanceBoost ?? 0 } : null,
  );
  const [err, setErr] = useState<string | null>(null);
  if (!a || !v) return null;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate(v);
    if (problem) return setErr(problem);
    actions.update(a.id, {
      ...v,
      title: v.title.trim(),
      dueTime: v.dueTime || undefined,
      estimatedMinutes: v.type === 'task' ? 0 : v.estimatedMinutes,
      importanceBoost: v.type === 'task' ? v.importanceBoost || undefined : undefined,
    });
    onClose();
  };

  return (
    <Modal title="EDIT ASSIGNMENT" onClose={onClose}>
      <form className="form" onSubmit={save} noValidate>
        <FormFields v={v} onChange={(nv) => { setV(nv); setErr(null); }} idPrefix="edit" />
        <label htmlFor="edit-logged">Minutes logged</label>
        <input
          id="edit-logged"
          type="number"
          min={0}
          max={5000}
          step={5}
          value={a.minutesLogged}
          onChange={(e) => actions.update(a.id, { minutesLogged: Math.max(0, e.target.valueAsNumber || 0) })}
        />
        <ScorePreview v={v} />
        {err && <p className="err" role="alert">{err}</p>}
        {a.repeat ? (
          <p className="dim small" style={{ margin: 0 }}>
            Repeats {freqLabel(a.repeat)}, with no end. Editing here changes only this one; new ones copy the latest.
          </p>
        ) : (
          a.recurrenceId && seriesCount > 1 && (
            <p className="dim small" style={{ margin: 0 }}>Part of a repeating series of {seriesCount}. Editing here changes only this one.</p>
          )
        )}
        <div className="modal-actions">
          <button type="button" className="btn danger" onClick={() => { actions.remove(a.id); onClose(); }}>
            Delete
          </button>
          {a.recurrenceId && seriesCount > 1 && (
            <button type="button" className="btn danger" onClick={() => { actions.removeSeries(a.recurrenceId!); onClose(); }} title="Delete every occurrence in this series">
              {a.repeat ? 'Delete series' : `Delete all ${seriesCount}`}
            </button>
          )}
          {a.repeat && (
            <button type="button" className="btn" onClick={() => { actions.stopRepeating(a.id); onClose(); }} title="Keep this one and earlier; no more after it">
              Stop after this
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={() => { actions.toggleComplete(a.id); onClose(); }}>
            {a.completed ? 'Mark active' : 'Mark complete'}
          </button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
