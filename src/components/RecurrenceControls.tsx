import { useEffect, useState } from 'react';
import { MAX_OCCURRENCES, RECUR_META, type RecurFreq, type RecurValue } from '../lib/recurrence';

const INF = '∞';
const isInf = (t: string) => /^\s*(∞|inf(inity|inite)?|forever|i)\s*$/i.test(t);

/** Shared "Repeat [freq] × [n | ∞] times" control used by the create form and the importers. */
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
  // The box holds text so it can show ∞; typing "inf" (or ∞) means forever.
  const shown = value.forever ? INF : String(value.count);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);

  const typed = (t: string) => {
    setText(t);
    if (isInf(t)) return onChange({ ...value, forever: true });
    const n = Math.round(Number(t));
    if (t.trim() && Number.isFinite(n)) onChange({ ...value, forever: false, count: Math.max(2, Math.min(MAX_OCCURRENCES, n)) });
  };

  return (
    <div className={`recur ${inline ? 'inline' : ''}`}>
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
              onFocus={(e) => e.target.select()}
              onBlur={() => setText(shown)}
              aria-label={`Number of times (2–${MAX_OCCURRENCES}, or ∞ for no end)`}
              title={`2–${MAX_OCCURRENCES}, or type “inf” for no end`}
            />
            times
            <button
              type="button"
              className="btn recur-inf"
              aria-pressed={!!value.forever}
              onClick={() => onChange({ ...value, forever: !value.forever })}
              title={value.forever ? 'Repeat a set number of times instead' : 'Repeat with no end'}
            >
              {INF}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
