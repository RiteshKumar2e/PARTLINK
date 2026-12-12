import { PasswordInput } from '../../components/ui/PasswordInput';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { resetPassword } from '../../api/auth';
import { Field } from '../../components/ui/Field';
import { Alert } from '../../components/ui/States';
import { AuthLayout } from './AuthLayout';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const m = useMutation({ mutationFn: () => resetPassword(token, pw) });
  const mismatch = confirm.length > 0 && pw !== confirm;
  return (
    <AuthLayout title="Choose a new password" subtitle="Setting a password signs you out of other sessions.">
      {m.isSuccess ? (
        <div className="stack">
          <Alert tone="success" title="Password updated">You can now sign in with your new password.</Alert>
          <Link to="/login" className="btn btn--primary btn--block">Sign in</Link>
        </div>
      ) : !token ? (
        <Alert tone="danger" title="Invalid link">This reset link is missing its token. Request a new one.</Alert>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (!mismatch) m.mutate(); }}>
          {m.error && <div className="form-error-banner" role="alert">{m.error.message}</div>}
          <Field label="New password" required hint="At least 10 characters, with letters and numbers.">
            <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
          </Field>
          <Field label="Confirm password" required error={mismatch ? 'Passwords do not match.' : undefined}>
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
          </Field>
          <button className="btn btn--primary btn--block btn--lg" disabled={m.isPending || !pw || mismatch}>
            {m.isPending && <span className="spinner" aria-hidden />} Set password
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
