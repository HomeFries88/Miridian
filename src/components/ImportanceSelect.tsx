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
