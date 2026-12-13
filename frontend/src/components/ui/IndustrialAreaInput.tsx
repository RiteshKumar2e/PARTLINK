import { useId, useMemo, type InputHTMLAttributes } from 'react';
import { useAreas } from '../../api/areas';
import { KNOWN_AREAS } from '../../lib/areas';

/** Free-text industrial area with suggestions: areas already on PARTLINK first, then well-known ones. */
export function IndustrialAreaInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const listId = useId();
  const { data } = useAreas();
  const options = useMemo(() => {
    const live = (data ?? []).map((a) => a.name);
    return [...live, ...KNOWN_AREAS.filter((k) => !live.includes(k))];
  }, [data]);
  return (
    <>
      <input
        {...rest}
        className="input"
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. MIDC Hingna, Nagpur"
        autoComplete="off"
        maxLength={120}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}
