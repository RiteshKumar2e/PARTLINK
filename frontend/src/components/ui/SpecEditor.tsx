import { Plus, X } from 'lucide-react';

export interface SpecRow {
  label: string;
  value: string;
  unit: string;
  tolerance?: string;
}

const SUGGESTIONS = ['Bore diameter', 'Outer diameter', 'Width', 'Seal type', 'Shaft diameter', 'Voltage', 'Power', 'Speed', 'Pressure', 'Thread', 'Sensing range', 'Output type', 'Belt profile', 'Length', 'Material', 'Port size', 'Frame size', 'Poles'];

/** Editable list of technical specifications. `withTolerance` adds a ± column for requests. */
export function SpecEditor({ rows, onChange, withTolerance }: { rows: SpecRow[]; onChange: (r: SpecRow[]) => void; withTolerance?: boolean }) {
  const update = (i: number, patch: Partial<SpecRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="spec-editor">
      <datalist id="spec-suggestions">
        {SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {rows.length > 0 && (
        <div className={`spec-editor__row spec-editor__head${withTolerance ? ' has-tol' : ''}`} aria-hidden>
          <span>Property</span>
          <span>Value</span>
          <span>Unit</span>
          {withTolerance && <span>± Tolerance</span>}
          <span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className={`spec-editor__row${withTolerance ? ' has-tol' : ''}`}>
          <input className="input" list="spec-suggestions" placeholder="e.g. Bore diameter" value={r.label} onChange={(e) => update(i, { label: e.target.value })} aria-label={`Specification ${i + 1} name`} />
          <input className="input input--mono" placeholder="25" value={r.value} onChange={(e) => update(i, { value: e.target.value })} aria-label={`Specification ${i + 1} value`} />
          <input className="input input--mono" placeholder="mm" value={r.unit} onChange={(e) => update(i, { unit: e.target.value })} aria-label={`Specification ${i + 1} unit`} />
          {withTolerance && (
            <input className="input input--mono" placeholder="0" inputMode="decimal" value={r.tolerance ?? ''} onChange={(e) => update(i, { tolerance: e.target.value })} aria-label={`Specification ${i + 1} tolerance`} />
          )}
          <button type="button" className="btn btn--ghost btn--icon" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`Remove specification ${i + 1}`}>
            <X />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn--sm" onClick={() => onChange([...rows, { label: '', value: '', unit: '', tolerance: '' }])}>
        <Plus /> Add specification
      </button>
    </div>
  );
}

export const specRowsToPayload = (rows: SpecRow[], withTolerance = false) =>
  rows
    .filter((r) => r.label.trim() && r.value.trim())
    .map((r) => ({
      label: r.label.trim(),
      value: r.value.trim(),
      unit: r.unit.trim() || null,
      ...(withTolerance && r.tolerance?.trim() ? { tolerance: Number(r.tolerance) } : {}),
    }));
