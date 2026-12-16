import { useEffect, useRef, useState } from 'react';
import { MAX_OCCURRENCES, RECUR_META, type RecurFreq, type RecurValue } from '../lib/recurrence';

const INF = 'INF';
const isInf = (t: string) => /∞|inf|forever/i.test(t); // "inf", "INF", "5inf"… all mean no end

/** Shared "Repeat [freq] × [n | INF] times" control used by the create form and the importers. */
export function RecurrenceControls({
  value,
  onChange,
  idPrefix,
  label = 'Repeat',
  inline = false,
}: {
  value: RecurValue;
  onChange: (v: RecurValue) => void;
  idPrefix: string;
  label?: string;
  inline?: boolean;
}) {
  // The box holds text so it can say INF; typing "inf" means no end.
  const shown = value.forever ? INF : String(value.count);
  const [text, setText] = useState(shown);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(shown); // don't rewrite the box while someone is typing in it
  }, [shown]);

  const typed = (t: string) => {
    setText(t);
    if (isInf(t)) return onChange({ ...value, forever: true });
    const n = Math.round(Number(t));
    if (t.trim() && Number.isFinite(n)) onChange({ ...value, forever: false, count: Math.max(2, Math.min(MAX_OCCURRENCES, n)) });
  };

  return (
    <div className={`recur ${inline ? 'inline' : ''}`} data-tour="repeat">
      <label htmlFor={`${idPrefix}-recur`}>{label}</label>
      <div className="recur-row">
        <select
          id={`${idPrefix}-recur`}
          className="recur-freq"
          value={value.freq}
          onChange={(e) => onChange({ ...value, freq: e.target.value as RecurFreq })}
        >
          {(Object.keys(RECUR_META) as RecurFreq[]).map((f) => (
            <option key={f} value={f}>
              {RECUR_META[f]}
            </option>
          ))}
        </select>
        {value.freq !== 'none' && (
          <span className="recur-count">
            ×
            <input
              type="text"
              inputMode="numeric"
              className={`recur-n ${value.forever ? 'inf' : ''}`}
              value={text}
              onChange={(e) => typed(e.target.value)}
              onFocus={(e) => {
                editing.current = true;
                e.target.select();
              }}
              onBlur={() => {
                editing.current = false;
                setText(shown); // tidy up: "inf" → INF, and anything half-typed goes back
              }}
              aria-label={`Number of times (2–${MAX_OCCURRENCES}, or INF for no end)`}
              title={`2–${MAX_OCCURRENCES}, or type INF for no end`}
            />
            times
          </span>
        )}
      </div>
    </div>
  );
}
