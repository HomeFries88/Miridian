import { IMPORTANCE_LEVELS } from '../lib/scoring';

/** Compact Importance picker (label + select) used inline in the importers. */
export function ImportanceSelect({ value, onChange, id }: { value: number; onChange: (v: number) => void; id: string }) {
  return (
    <label className="imp-pick" htmlFor={id}>
      Importance
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {IMPORTANCE_LEVELS.map((lvl) => (
          <option key={lvl.label} value={lvl.boost}>
            {lvl.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Compact per-row importance select (shown in 'each'/Customize mode). */
export function ImportanceCell({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <select className="cal-imp" value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} aria-label="Importance" title="Importance">
      {IMPORTANCE_LEVELS.map((lvl) => (
        <option key={lvl.label} value={lvl.boost}>
          {lvl.label}
        </option>
      ))}
    </select>
  );
}
