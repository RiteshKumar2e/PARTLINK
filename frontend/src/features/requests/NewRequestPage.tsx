import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCreateRequest } from '../../api/requests';
import { ApiError } from '../../api/client';
import { useMe } from '../../api/auth';
import { PageHeader } from '../../components/ui/PageHeader';
import { Field } from '../../components/ui/Field';
import { SpecEditor, specRowsToPayload, type SpecRow } from '../../components/ui/SpecEditor';
import { Alert } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { CATEGORIES, CONDITION_LABEL, FULFILMENT_LABEL, URGENCY_LABEL } from '../../lib/labels';
import { toLocalInput } from '../../lib/format';
import type { Urgency } from '../../api/types';

const DEFAULT_DAYS: Record<Urgency, number> = { critical: 1, high: 3, normal: 7, low: 21 };

export default function NewRequestPage() {
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const nav = useNavigate();
  const toast = useToast();
  const create = useCreateRequest();
  const [urgency, setUrgency] = useState<Urgency>('high');
  const [f, setF] = useState({
    title: '',
    partName: params.get('partName') ?? '',
    manufacturer: params.get('manufacturer') ?? '',
    partNumber: params.get('partNumber') ?? '',
    category: params.get('category') ?? '',
    quantity: '1',
    requiredBy: toLocalInput(new Date(Date.now() + DEFAULT_DAYS.high * 86_400_000)),
    machineInfo: '',
    fulfilmentPreference: 'either',
    maxDistanceKm: '150',
    notes: '',
  });
  const [conditions, setConditions] = useState<string[]>(['new']);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.title.trim().length < 4) errs.title = 'Give the request a short title (what stopped, where).';
    if (f.partName.trim().length < 2) errs.partName = 'Part name is required.';
    if (!f.category) errs.category = 'Select a category.';
    if (!(Number(f.quantity) >= 1)) errs.quantity = 'Quantity must be at least 1.';
    if (!f.requiredBy || new Date(f.requiredBy).getTime() <= Date.now()) errs.requiredBy = 'Required-by must be in the future.';
    if (conditions.length === 0) errs.acceptableConditions = 'Accept at least one condition.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    create.mutate(
      {
        title: f.title.trim(),
        partName: f.partName.trim(),
        manufacturer: f.manufacturer || null,
        partNumber: f.partNumber || null,
        category: f.category,
        quantity: Number(f.quantity),
        urgency,
        requiredBy: new Date(f.requiredBy).toISOString(),
        machineInfo: f.machineInfo || null,
        fulfilmentPreference: f.fulfilmentPreference,
        acceptableConditions: conditions,
        maxDistanceKm: f.maxDistanceKm ? Number(f.maxDistanceKm) : null,
        notes: f.notes || null,
        specs: specRowsToPayload(specs, true),
      },
      {
        onSuccess: (r) => {
          toast.success(r.matchCount > 0 ? `Request created — routed to ${r.matchCount} matching listing${r.matchCount === 1 ? '' : 's'}.` : 'Request created. No matching listings yet; it stays open to the network.');
          nav(`/app/requests/${r.id}`, { replace: true });
        },
        onError: (err) => {
          if (err instanceof ApiError) setErrors(err.fieldErrors());
        },
      },
    );
  };

  return (
    <>
      <PageHeader crumbs={[{ label: 'Requests', to: '/app/requests' }, { label: 'New request' }]} title="New spare-part request" subtitle="Describe what you need precisely. Specifications you state are enforced as constraints when matching." />
      {!me?.user.emailVerified && <div style={{ marginBottom: 'var(--s-4)' }}><Alert tone="warning" title="Email not verified">Verify your email address before creating requests.</Alert></div>}
      <form onSubmit={submit} noValidate className="panel">
        <div className="panel__body">
          {create.error && !(create.error instanceof ApiError && create.error.code === 'VALIDATION_FAILED') && <div className="form-error-banner" role="alert" style={{ marginBottom: 16 }}>{create.error.message}</div>}
          <section className="form-section">
            <div className="form-section__intro"><h2>Urgency</h2><p>Critical and high requests also email matching suppliers.</p></div>
            <div className="urgency-picker" role="radiogroup" aria-label="Urgency">
              {(['critical', 'high', 'normal', 'low'] as Urgency[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={urgency === u}
                  className={`urgency-option urgency-option--${u}`}
                  onClick={() => { setUrgency(u); set('requiredBy', toLocalInput(new Date(Date.now() + DEFAULT_DAYS[u] * 86_400_000))); }}
                >
                  <span className={`urgency urgency--${u}`}>{URGENCY_LABEL[u]}</span>
                  <small>{u === 'critical' ? 'Production stopped' : u === 'high' ? 'Stoppage imminent' : u === 'normal' ? 'Planned maintenance' : 'Restocking'}</small>
                </button>
              ))}
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Part</h2><p>An exact manufacturer part number gives the strongest matches.</p></div>
            <div className="form-grid">
              <Field label="Request title" required error={errors.title} className="span-all" hint="e.g. “Line 3 conveyor stopped — drive bearing failed”">
                <input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} />
              </Field>
              <Field label="Part name" required error={errors.partName}><input className="input" value={f.partName} onChange={(e) => set('partName', e.target.value)} /></Field>
              <Field label="Category" required error={errors.category}>
                <select className="select" value={f.category} onChange={(e) => set('category', e.target.value)}>
                  <option value="">Select…</option>
                  {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </Field>
              <Field label="Manufacturer"><input className="input" value={f.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
              <Field label="Manufacturer part number"><input className="input input--mono" value={f.partNumber} onChange={(e) => set('partNumber', e.target.value)} /></Field>
              <Field label="Machine / equipment" className="span-all" hint="Make, model and position — helps suppliers suggest the right part.">
                <input className="input" value={f.machineInfo} onChange={(e) => set('machineInfo', e.target.value)} />
              </Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Specifications</h2><p>Listings that state a conflicting value are excluded. Leave tolerance empty for an exact requirement.</p></div>
            <SpecEditor rows={specs} onChange={setSpecs} withTolerance />
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Quantity & timing</h2></div>
            <div className="form-grid form-grid--3">
              <Field label="Quantity" required error={errors.quantity}><input className="input" type="number" min={1} inputMode="numeric" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></Field>
              <Field label="Required by" required error={errors.requiredBy}><input className="input" type="datetime-local" value={f.requiredBy} onChange={(e) => set('requiredBy', e.target.value)} /></Field>
              <Field label="Search radius" hint="Straight-line distance from your site.">
                <select className="select" value={f.maxDistanceKm} onChange={(e) => set('maxDistanceKm', e.target.value)}>
                  {['25', '50', '100', '150', '300', '500'].map((d) => <option key={d} value={d}>{d} km</option>)}
                  <option value="">No limit</option>
                </select>
              </Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Terms</h2></div>
            <div className="stack">
              <fieldset className="filter-group">
                <legend>Acceptable condition</legend>
                <div className="cluster-lg">
                  {(['new', 'refurbished', 'used'] as const).map((c) => (
                    <label key={c} className="check">
                      <input type="checkbox" checked={conditions.includes(c)} onChange={() => setConditions((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c]))} />
                      <span className="check__text">{CONDITION_LABEL[c]}</span>
                    </label>
                  ))}
                </div>
                {errors.acceptableConditions && <span className="field__error">{errors.acceptableConditions}</span>}
              </fieldset>
              <Field label="Pickup or delivery">
                <select className="select" value={f.fulfilmentPreference} onChange={(e) => set('fulfilmentPreference', e.target.value)} style={{ maxWidth: 280 }}>
                  {Object.entries(FULFILMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Notes for suppliers"><textarea className="textarea" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
            </div>
          </section>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => nav(-1)}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={create.isPending}>
              {create.isPending && <span className="spinner" aria-hidden />} Create request & find matches
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
