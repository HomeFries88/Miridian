import { forwardRef, useState } from 'react';
import type { AssignmentType } from '../types';
import { actions, useStore } from '../store';
import { addDays, daysBetween, fmtMinutes } from '../lib/dates';
import { IMPORTANCE_LEVELS, QUADRANT_META, TYPE_META, importance, linesOf, quadrantOf, urgency } from '../lib/scoring';
import { NO_RECUR, freqLabel, recurDates, seriesId, type RecurValue } from '../lib/recurrence';
import { RecurrenceControls } from './RecurrenceControls';

export interface FormValues {
  title: string;
  dueDate: string;
  dueTime: string; // '' = none (deadline is end of the due day)
  type: AssignmentType;
  estimatedMinutes: number;
  importanceBoost: number;
}

export function validate(v: FormValues): string | null {
  if (!v.title.trim()) return 'Title is required';
  if (v.title.length > 120) return 'Title is too long (max 120)';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate)) return 'Pick a due date';
  // Tasks take 0 time, so the duration doesn't apply to them.
  if (v.type !== 'task' && !(v.estimatedMinutes >= 5 && v.estimatedMinutes <= 1200)) return 'Duration must be 5–1200 minutes';
  return null;
}

export function ScorePreview({ v }: { v: FormValues }) {
  const today = useStore((s) => s.today);
  const settings = useStore((s) => s.settings);
  const daily = settings.dailyStudyMinutes;
  const isTask = v.type === 'task';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dueDate) || (!isTask && !(v.estimatedMinutes > 0))) return <p className="preview">&gt; awaiting input_</p>;
  const est = isTask ? 0 : v.estimatedMinutes;
  const d = daysBetween(today, v.dueDate);
  const I = importance(v.type, est, v.importanceBoost);
  const U = urgency(d, est, daily);
  return (
    <p className="preview" aria-live="polite">
      &gt; I {I.toFixed(1)} · U {U.toFixed(1)} → <b>{QUADRANT_META[quadrantOf(I, d, linesOf(settings))].label}</b>
    </p>
  );
}

export function FormFields(props: { v: FormValues; onChange: (v: FormValues) => void; idPrefix: string; titleRef?: React.Ref<HTMLInputElement> }) {
  const { v, onChange, idPrefix } = props;
  const isEvent = v.type === 'event';
  const isTask = v.type === 'task';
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
      {(() => {
        const typeField = (
          <>
            <label htmlFor={`${idPrefix}-type`}>Type</label>
            <select
              id={`${idPrefix}-type`}
              value={v.type}
              onChange={(e) => {
                const type = e.target.value as AssignmentType;
                // Tasks carry no duration; other types carry no manual importance.
                const estimatedMinutes = type === 'task' ? 0 : v.estimatedMinutes > 0 ? v.estimatedMinutes : 30;
                const importanceBoost = type === 'task' ? v.importanceBoost : 0;
                onChange({ ...v, type, estimatedMinutes, importanceBoost });
              }}
            >
              {(Object.keys(TYPE_META) as AssignmentType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_META[t].label}
                </option>
              ))}
            </select>
          </>
        );
        // Importance is a task-only concept (a 0-time marker's weight); other types
        // get their importance from type + duration instead.
        return isTask ? (
          <div className="row2">
            <div>{typeField}</div>
            <div>
              <label htmlFor={`${idPrefix}-imp`}>Importance</label>
              <select id={`${idPrefix}-imp`} value={v.importanceBoost} onChange={(e) => onChange({ ...v, importanceBoost: Number(e.target.value) })}>
                {IMPORTANCE_LEVELS.map((lvl) => (
                  <option key={lvl.label} value={lvl.boost}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          typeField
        );
      })()}
      {!isTask && (
        <>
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
      )}
    </>
  );
}

export const AssignmentForm = forwardRef<HTMLInputElement>(function AssignmentForm(_props, titleRef) {
  const today = useStore((s) => s.today);
  const blank = (): FormValues => ({ title: '', dueDate: addDays(today, 3), dueTime: '', type: 'daily', estimatedMinutes: 30, importanceBoost: 0 });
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
    const base = { title, dueTime: v.dueTime || undefined, type: v.type, estimatedMinutes: v.type === 'task' ? 0 : v.estimatedMinutes, importanceBoost: v.type === 'task' ? v.importanceBoost || undefined : undefined };
    const dates = recurDates(v.dueDate, recur.freq, recur.count);
    if (recur.freq !== 'none' && recur.forever) {
      // The first one now; the next ones keep appearing on their own, about two weeks ahead.
      actions.addMany([{ ...base, dueDate: v.dueDate, recurrenceId: seriesId(), repeat: recur.freq }]);
      actions.toast(`Added “${title}” — repeats ${freqLabel(recur.freq)}`);
    } else if (dates.length > 1) {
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
      {/* Pinned to the bottom of the panel so it's always reachable on short screens. */}
      <div className="form-submit">
        {err && <p className="err" role="alert">{err}</p>}
        <button type="submit" className="btn primary wide">
          {recur.freq !== 'none' && recur.forever ? '+ Add repeating' : count > 1 ? `+ Add ${count} occurrences` : '+ Add assignment'}
        </button>
      </div>
    </form>
  );
});
