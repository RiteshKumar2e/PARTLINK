import { useRef, useState } from 'react';
import { HoneypotField } from '../../components/ui/HoneypotField';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { forgotPassword } from '../../api/auth';
import { Field } from '../../components/ui/Field';
import { Alert } from '../../components/ui/States';
import { AuthLayout } from './AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const trap = useRef<HTMLInputElement>(null);
  const m = useMutation({
    mutationFn: forgotPassword,
    onSuccess: (r) => r.devResetUrl && console.info('[dev] reset link:', r.devResetUrl),
  });
  return (
    <AuthLayout title="Reset your password" subtitle="We will email a reset link if an account exists for this address." footer={<Link to="/login" className="link">Back to sign in</Link>}>
      {m.isSuccess ? (
        <Alert tone="success" title="Check your email">If an account exists for {email}, a reset link valid for one hour has been sent.</Alert>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); m.mutate({ email, company_url: trap.current?.value }); }}>
          <HoneypotField ref={trap} />
          {m.error && <div className="form-error-banner" role="alert">{m.error.message}</div>}
          <Field label="Work email" required>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
          </Field>
          <button className="btn btn--primary btn--block btn--lg" disabled={m.isPending || !email}>
            {m.isPending && <span className="spinner" aria-hidden />} Send reset link
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
