import { fmtMinutes } from '../lib/dates';

export type DurMode = 'all' | 'each';

/**
 * Duration control for the import dialogs. A mode toggle:
 *  - 'all'  → the slider sets the same duration for every item.
 *  - 'each' → per-row boxes (see DurationCell) let you set each one; the slider
 *             is the default that un-edited rows follow.
 */
export function DurationControls({
  mode,
  setMode,
  value,
  onChange,
}: {
  mode: DurMode;
  setMode: (m: DurMode) => void;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="import-dur">
      <div className="seg dur-seg" role="tablist" aria-label="Duration mode">
        <button type="button" role="tab" aria-selected={mode === 'all'} className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>
          Same for all
        </button>
        <button type="button" role="tab" aria-selected={mode === 'each'} className={mode === 'each' ? 'on' : ''} onClick={() => setMode('each')}>
          Customize
        </button>
      </div>
      {mode === 'all' ? (
        <>
          <input
            type="range"
            className="est-slider"
            min={5}
            max={480}
            step={5}
            value={Math.min(Math.max(value, 5), 480)}
            onChange={(e) => onChange(e.target.valueAsNumber)}
            aria-label="Estimated duration"
          />
          <span className="est-val">{fmtMinutes(value)}</span>
        </>
      ) : (
        <span className="dim small">Set each below ↓</span>
      )}
    </div>
  );
}

/** Compact per-row estimated-minutes box (shown in 'each' mode). */
export function DurationCell({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <input
      type="number"
      className="cal-dur"
      min={5}
      max={1200}
      step={5}
      disabled={disabled}
      value={Number.isFinite(value) ? value : 30}
      onChange={(e) => onChange(Math.max(5, Math.round(e.target.valueAsNumber || 5)))}
      aria-label="Estimated minutes"
      title="Estimated minutes to complete"
    />
  );
}
