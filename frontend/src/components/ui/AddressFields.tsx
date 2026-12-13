import { useEffect, useId, useMemo, useState } from 'react';
import { usePincodeLookup, usePincodeSuggestions } from '../../api/geo';
import { INDIA_STATES, STATE_NAMES, isIndia, matchState } from '../../lib/india';
import { Field } from './Field';

export interface Address {
  region: string;
  city: string;
  country: string;
  postalCode: string;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * State → city → PIN code, laid out as two rows of a .form-grid (State | City, PIN code | Country).
 * In India the state is a list, the city suggests that state's main cities, and the PIN code suggests
 * the PINs of matching areas (India Post directory). Typing a known PIN fills in the state and city
 * when they are still empty. Every field still accepts free text, so nothing blocks an unusual address.
 */
export function AddressFields({
  value,
  onChange,
  errors = {},
}: {
  value: Address;
  onChange: (patch: Partial<Address>) => void;
  errors?: Partial<Record<keyof Address, string>>;
}) {
  const uid = useId();
  const india = isIndia(value.country);

  // Older entries may hold "JH" or "jharkhand": show them as the proper state name.
  useEffect(() => {
    if (!india || !value.region || STATE_NAMES.includes(value.region)) return;
    const known = matchState(value.region);
    if (known) onChange({ region: known });
  }, [india, value.region, onChange]);

  const cities = useMemo(() => (india && INDIA_STATES[value.region]) || [], [india, value.region]);
  const city = useDebounced(value.city, 400);
  const suggestions = usePincodeSuggestions(city, value.region, india);
  const pin = value.postalCode.trim();
  const lookup = usePincodeLookup(pin, india);
  const found = lookup.data?.[0];

  // A recognised PIN completes whatever is still empty.
  useEffect(() => {
    if (!found || found.pincode !== pin) return;
    const patch: Partial<Address> = {};
    if (!value.region) patch.region = matchState(found.state) ?? found.state;
    if (!value.city.trim()) patch.city = found.district;
    if (Object.keys(patch).length) onChange(patch);
    // Only when a new PIN resolves; not on every keystroke in the other fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, pin]);

  const pinHint = (() => {
    if (!india) return undefined;
    if (/^\d{6}$/.test(pin)) {
      if (lookup.isFetching) return 'Looking up this PIN…';
      if (found) {
        const areas = [...new Set(lookup.data!.map((o) => o.name))];
        const where = `${areas.slice(0, 2).join(', ')}${areas.length > 2 ? ` +${areas.length - 2} more` : ''} · ${found.district}, ${found.state}`;
        const other = value.region && matchState(found.state) !== value.region;
        return other ? `This PIN is in ${found.state} (${found.district}), not ${value.region}.` : where;
      }
      if (lookup.isSuccess) return 'PIN not found in the India Post directory. Check the number.';
      return undefined;
    }
    if (suggestions.isFetching) return `Finding PIN codes for ${city}…`;
    if (suggestions.data?.length) return `${suggestions.data.length} PIN codes for ${city} — pick one or type yours.`;
    return value.region ? 'Choose your city to see its PIN codes.' : 'Choose your state and city to see PIN codes.';
  })();

  const regionOptions = value.region && !STATE_NAMES.includes(value.region) ? [value.region, ...STATE_NAMES] : STATE_NAMES;

  return (
    <>
      <Field label="State" required={india} error={errors.region}>
        {india ? (
          <select className="select" value={value.region} onChange={(e) => onChange({ region: e.target.value })} autoComplete="address-level1">
            <option value="">Select state</option>
            {regionOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        ) : (
          <input className="input" value={value.region} onChange={(e) => onChange({ region: e.target.value })} autoComplete="address-level1" />
        )}
      </Field>
      <Field
        label="City / industrial area"
        required
        error={errors.city}
        hint={india && cities.length ? 'Pick from the list or type any town or industrial area.' : undefined}
      >
        <input
          className="input"
          value={value.city}
          onChange={(e) => onChange({ city: e.target.value })}
          list={cities.length ? `${uid}-cities` : undefined}
          placeholder={india && !value.region ? 'Select a state first' : undefined}
          autoComplete="address-level2"
        />
      </Field>
      <Field label={india ? 'PIN code' : 'Postal code'} error={errors.postalCode} hint={pinHint}>
        <input
          className="input"
          value={value.postalCode}
          onChange={(e) => onChange({ postalCode: india ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value })}
          list={india && suggestions.data?.length ? `${uid}-pins` : undefined}
          inputMode={india ? 'numeric' : undefined}
          placeholder={india ? '6-digit PIN' : undefined}
          autoComplete="postal-code"
        />
      </Field>
      <Field label="Country" required error={errors.country}>
        <input className="input" value={value.country} onChange={(e) => onChange({ country: e.target.value })} autoComplete="country-name" />
      </Field>

      {cities.length > 0 && (
        <datalist id={`${uid}-cities`}>
          {cities.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      )}
      {india && suggestions.data && suggestions.data.length > 0 && (
        <datalist id={`${uid}-pins`}>
          {suggestions.data.map((o) => (
            <option key={`${o.pincode}-${o.name}`} value={o.pincode} label={`${o.name} · ${o.district}`} />
          ))}
        </datalist>
      )}
    </>
  );
}
