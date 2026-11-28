import { forwardRef, useState } from 'react';
import type { AssignmentType } from '../types';
import { actions, useStore } from '../store';
import { addDays, daysBetween, fmtMinutes } from '../lib/dates';
import { QUADRANT_META, TYPE_META, importance, quadrantOf, urgency } from '../lib/scoring';
import { NO_RECUR, recurDates, seriesId, type RecurValue } from '../lib/recurrence';
import { RecurrenceControls } from './RecurrenceControls';

export interface FormValues {
  title: string;
  dueDate: string;
  dueTime: string; // '' = none (deadline is end of the due day)
  type: AssignmentType;
  estimatedMinutes: number;
}

export function validate(v: FormValues): string | null {
  if (!v.title.trim()) return 'Title is required';
  if (v.title.length > 120) return 'Title is too long (max 120)';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate)) return 'Pick a due date';
  if (!(v.estimatedMinutes >= 5 && v.estimatedMinutes <= 1200)) return 'Duration must be 5–1200 minutes';
  return null;
}

export function ScorePreview({ v }: { v: FormValues }) {
  const today = useStore((s) => s.today);
  const daily = useStore((s) => s.settings.dailyStudyMinutes);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate) || !(v.estimatedMinutes > 0)) return <p className="preview">&gt; awaiting input_</p>;
  const d = daysBetween(today, v.dueDate);
  const I = importance(v.type, v.estimatedMinutes);
  const U = urgency(d, v.estimatedMinutes, daily);
  return (
    <p className="preview" aria-live="polite">
      &gt; I {I.toFixed(1)} · U {U.toFixed(1)} → <b>{QUADRANT_META[quadrantOf(I, d)].label}</b>
    </p>
  );
}

export function FormFields(props: { v: FormValues; onChange: (v: FormValues) => void; idPrefix: string; titleRef?: React.Ref<HTMLInputElement> }) {
  const { v, onChange, idPrefix } = props;
  const isEvent = v.type === 'event';
  return (
    <>
      <label htmlFor={`${idPrefix}-title`}>{isEvent ? 'Event name' : 'Assignment title'}</label>
      <input
        id={`${idPrefix}-title`}
        ref={props.titleRef}
        value={v.title}
        maxLength={120}
        placeholder={isEvent ? 'e.g. Soccer practice' : 'e.g. Chem lab report'}
        onChange={(e) => onChange({ ...v, title: e.target.value })}
        autoComplete="off"
      />
      <div className="row2">
        <div>
          <label htmlFor={`${idPrefix}-due`}>{isEvent ? 'Date' : 'Due date'}</label>
          <input id={`${idPrefix}-due`} type="date" value={v.dueDate} onChange={(e) => onChange({ ...v, dueDate: e.target.value })} />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-time`}>
            {isEvent ? 'Start time' : 'Due time'} <span className="opt">({isEvent ? 'blocks your plan' : 'optional'})</span>
          </label>
          <div className="time-row">
            <input id={`${idPrefix}-time`} type="time" value={v.dueTime} onChange={(e) => onChange({ ...v, dueTime: e.target.value })} />
            {v.dueTime && (
              <button type="button" className="btn small time-clear" onClick={() => onChange({ ...v, dueTime: '' })} title={isEvent ? 'Clear start time' : 'Clear time (use end of day)'} aria-label="Clear time">
                ×
              </button>
            )}
          </div>
        </div>
      </div>
      <label htmlFor={`${idPrefix}-type`}>Type</label>
      <select id={`${idPrefix}-type`} value={v.type} onChange={(e) => onChange({ ...v, type: e.target.value as AssignmentType })}>
        {(Object.keys(TYPE_META) as AssignmentType[]).map((t) => (
          <option key={t} value={t}>
            {TYPE_META[t].label}
          </option>
        ))}
      </select>
      <label htmlFor={`${idPrefix}-est`}>
        {isEvent ? 'Length' : 'Estimated duration'} <span className="est-val">{Number.isFinite(v.estimatedMinutes) && v.estimatedMinutes > 0 ? fmtMinutes(v.estimatedMinutes) : '—'}</span>
      </label>
      <div className="est-row">
        <input
          className="est-slider"
          type="range"
          min={5}
          max={480}
          step={5}
          value={Number.isFinite(v.estimatedMinutes) ? Math.min(Math.max(v.estimatedMinutes, 5), 480) : 30}
          onChange={(e) => onChange({ ...v, estimatedMinutes: e.target.valueAsNumber })}
          aria-label="Estimated duration (slider)"
        />
        <input
          id={`${idPrefix}-est`}
          className="est-num"
          type="number"
          min={5}
          max={1200}
          step={5}
          value={Number.isFinite(v.estimatedMinutes) ? v.estimatedMinutes : ''}
          onChange={(e) => onChange({ ...v, estimatedMinutes: e.target.valueAsNumber })}
          aria-label="Estimated duration (minutes)"
        />
        <span className="dim small">min</span>
      </div>
    </>
  );
}

export const AssignmentForm = forwardRef<HTMLInputElement>(function AssignmentForm(_props, titleRef) {
  const today = useStore((s) => s.today);
  const blank = (): FormValues => ({ title: '', dueDate: addDays(today, 3), dueTime: '', type: 'daily', estimatedMinutes: 30 });
  const [v, setV] = useState<FormValues>(blank);
  const [recur, setRecur] = useState<RecurValue>(NO_RECUR);
  const [err, setErr] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate(v);
    if (problem) {
      setErr(problem);
      return;
    }
    const title = v.title.trim();
    const base = { title, dueTime: v.dueTime || undefined, type: v.type, estimatedMinutes: v.estimatedMinutes };
    const dates = recurDates(v.dueDate, recur.freq, recur.count);
    if (dates.length > 1) {
      const rid = seriesId();
      actions.addMany(dates.map((dueDate) => ({ ...base, dueDate, recurrenceId: rid })));
      actions.toast(`Added ${dates.length} × “${title}”`);
    } else {
      actions.add({ ...base, dueDate: v.dueDate });
      actions.toast(`Added “${title}”`);
    }
    setV({ ...blank(), type: v.type, dueDate: v.dueDate });
    setErr(null);
    (titleRef as React.RefObject<HTMLInputElement>)?.current?.focus();
  };

  const count = recurDates(v.dueDate, recur.freq, recur.count).length;

  return (
    <form className="form" onSubmit={submit} noValidate>
      <FormFields v={v} onChange={(nv) => { setV(nv); setErr(null); }} idPrefix="new" titleRef={titleRef} />
      <RecurrenceControls value={recur} onChange={setRecur} idPrefix="new" />
      <ScorePreview v={v} />
      {err && <p className="err" role="alert">{err}</p>}
      <button type="submit" className="btn primary wide">{count > 1 ? `+ Add ${count} occurrences` : '+ Add assignment'}</button>
    </form>
  );
});
