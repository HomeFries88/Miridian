import { RECUR_META, type RecurFreq, type RecurValue } from '../lib/recurrence';

/** Shared "Repeat [freq] [forever | × n times]" control used by the create form and the importers. */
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
            <select
              className="recur-until"
              value={value.forever ? 'forever' : 'count'}
              onChange={(e) => onChange({ ...value, forever: e.target.value === 'forever' })}
              aria-label="How long it repeats"
            >
              <option value="forever">forever</option>
              <option value="count">a set number of times</option>
            </select>
          </span>
        )}
        {value.freq !== 'none' && !value.forever && (
          <span className="recur-count">
            ×
            <input
              type="number"
              min={2}
              max={60}
              step={1}
              value={value.count}
              onChange={(e) => onChange({ ...value, count: Math.max(2, Math.min(60, Math.round(e.target.valueAsNumber) || 2)) })}
              aria-label="Number of occurrences"
            />
            times
          </span>
        )}
      </div>
    </div>
  );
}
