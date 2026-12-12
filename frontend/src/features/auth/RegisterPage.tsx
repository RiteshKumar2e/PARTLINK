import { PasswordInput } from '../../components/ui/PasswordInput';
import { useState, useRef } from 'react';
import { HoneypotField } from '../../components/ui/HoneypotField';
import { Link, useNavigate } from 'react-router-dom';
import { Factory, Truck, Wrench } from 'lucide-react';
import { useRegister, type RegisterInput } from '../../api/auth';
import { ApiError } from '../../api/client';
import { Field } from '../../components/ui/Field';
import { LocationPicker } from '../../components/map/NetworkMap';
import { useToast } from '../../components/ui/Toast';
import { AuthLayout } from './AuthLayout';

const TYPES = [
  { value: 'factory', label: 'Factory', icon: Factory, desc: 'Buy parts urgently, list surplus spares' },
  { value: 'supplier', label: 'Supplier / dealer', icon: Truck, desc: 'Maintain a catalogue, quote on requests' },
  { value: 'repair_shop', label: 'Repair shop', icon: Wrench, desc: 'Sell new, used and refurbished parts' },
] as const;

type Form = Omit<RegisterInput, 'latitude' | 'longitude'> & { location: { lat: number; lng: number } | null };

export default function RegisterPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [f, setF] = useState<Form>({
    organizationName: '',
    organizationType: 'factory',
    fullName: '',
    jobTitle: '',
    email: '',
    password: '',
    phone: '',
    addressLine: '',
    city: '',
    region: '',
    country: 'India',
    postalCode: '',
    location: null,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const register = useRegister();
  const nav = useNavigate();
  const toast = useToast();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const validateStep = (s: number): boolean => {
    const e: Record<string, string> = {};
    if (s === 1 && f.organizationName.trim().length < 2) e.organizationName = 'Organization name is required.';
    if (s === 2) {
      if (!f.city.trim()) e.city = 'City is required.';
      if (f.country.trim().length < 2) e.country = 'Country is required.';
      if (!f.location) e.location = 'Click the map to mark your site. It is used to calculate distances to suppliers.';
    }
    if (s === 3) {
      if (f.fullName.trim().length < 2) e.fullName = 'Your name is required.';
      if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email address.';
      if (f.password.length < 10 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'At least 10 characters, with letters and numbers.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const trap = useRef<HTMLInputElement>(null);
  const submit = () => {
    if (!validateStep(3) || !f.location) return;
    const { location, ...rest } = f;
    register.mutate(
      { ...rest, latitude: location.lat, longitude: location.lng, company_url: trap.current?.value },
      {
        onSuccess: (me) => {
          if (me.devVerificationUrl) console.info('[dev] verification link:', me.devVerificationUrl);
          toast.success('Organization registered. Check your email to verify your address.');
          nav('/app', { replace: true });
        },
        onError: (err) => {
          if (err instanceof ApiError) {
            const fe = err.fieldErrors();
            setErrors(fe);
            if (fe.city || fe.country || fe.latitude) setStep(2);
            else if (fe.organizationName) setStep(1);
          }
        },
      },
    );
  };

  return (
    <AuthLayout
      title="Register your business"
      subtitle={`Step ${step} of 3 — ${step === 1 ? 'Organization' : step === 2 ? 'Site location' : 'Your account'}`}
      wide
      footer={<>Already registered? <Link to="/login" className="link">Sign in</Link></>}
    >
      <div className="progress" style={{ marginBottom: 'var(--s-6)' }} aria-hidden>
        <span style={{ width: `${(step / 3) * 100}%` }} />
      </div>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step < 3) {
            if (validateStep(step)) setStep((s) => (s + 1) as 2 | 3);
          } else submit();
        }}
      >
        <HoneypotField ref={trap} />
        {register.error && !(register.error instanceof ApiError && register.error.code === 'VALIDATION_FAILED') && (
          <div className="form-error-banner" role="alert">{register.error.message}</div>
        )}

        {step === 1 && (
          <>
            <fieldset className="type-picker">
              <legend className="field__label">Organization type</legend>
              {TYPES.map((t) => (
                <label key={t.value} className={`type-option${f.organizationType === t.value ? ' is-selected' : ''}`}>
                  <input type="radio" name="orgType" value={t.value} checked={f.organizationType === t.value} onChange={() => set('organizationType', t.value)} />
                  <t.icon aria-hidden />
                  <span>
                    <strong>{t.label}</strong>
                    <small>{t.desc}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <Field label="Registered organization name" required error={errors.organizationName}>
              <input className="input" value={f.organizationName} onChange={(e) => set('organizationName', e.target.value)} autoComplete="organization" />
            </Field>
            <Field label="Business phone" hint="Shown to organizations you transact with.">
              <input className="input" type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" />
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <div className="form-grid">
              <Field label="Street address" className="span-all">
                <input className="input" value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} autoComplete="street-address" />
              </Field>
              <Field label="City / industrial area" required error={errors.city}>
                <input className="input" value={f.city} onChange={(e) => set('city', e.target.value)} autoComplete="address-level2" />
              </Field>
              <Field label="State / region">
                <input className="input" value={f.region} onChange={(e) => set('region', e.target.value)} autoComplete="address-level1" />
              </Field>
              <Field label="Country" required error={errors.country}>
                <input className="input" value={f.country} onChange={(e) => set('country', e.target.value)} autoComplete="country-name" />
              </Field>
              <Field label="Postal code">
                <input className="input" value={f.postalCode} onChange={(e) => set('postalCode', e.target.value)} autoComplete="postal-code" />
              </Field>
            </div>
            <div className="field">
              <span className="field__label">Site on the map <span className="req">*</span></span>
              <LocationPicker value={f.location} onChange={(v) => set('location', v)} />
              {errors.location ? (
                <span className="field__error">{errors.location}</span>
              ) : (
                <span className="field__hint">
                  {f.location ? <>Pinned at <span className="code">{f.location.lat.toFixed(5)}, {f.location.lng.toFixed(5)}</span> — drag the pin to adjust.</> : 'Click your plant or warehouse on the map.'}
                </span>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <div className="form-grid">
            <Field label="Full name" required error={errors.fullName}>
              <input className="input" value={f.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" />
            </Field>
            <Field label="Job title">
              <input className="input" value={f.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} autoComplete="organization-title" />
            </Field>
            <Field label="Work email" required error={errors.email} className="span-all">
              <input className="input" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" />
            </Field>
            <Field label="Password" required error={errors.password} hint="At least 10 characters, with letters and numbers." className="span-all">
              <PasswordInput value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
            </Field>
          </div>
        )}

        <div className="spread" style={{ marginTop: 'var(--s-2)' }}>
          {step > 1 ? (
            <button type="button" className="btn" onClick={() => setStep((s) => (s - 1) as 1 | 2)}>Back</button>
          ) : (
            <span />
          )}
          <button className="btn btn--primary" type="submit" disabled={register.isPending}>
            {register.isPending && <span className="spinner" aria-hidden />}
            {step < 3 ? 'Continue' : 'Create organization'}
          </button>
        </div>
        {step === 3 && <p className="text-xs text-muted">Your organization will appear as unverified until a PARTLINK administrator reviews it.</p>}
      </form>
    </AuthLayout>
  );
}
