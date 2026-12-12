import { PasswordInput } from '../../components/ui/PasswordInput';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLogin } from '../../api/auth';
import { Field } from '../../components/ui/Field';
import { AuthLayout } from './AuthLayout';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useLogin();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const safeNext = next && next.startsWith('/app') ? next : '/app';

  return (
    <AuthLayout
      title="Sign in to PARTLINK"
      subtitle="Use the email address registered to your organization."
      footer={<>New to PARTLINK? <Link to="/register" className="link">Register your business</Link></>}
    >
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate({ email, password }, { onSuccess: () => nav(safeNext, { replace: true }) });
        }}
      >
        {login.error && <div className="form-error-banner" role="alert">{login.error.message}</div>}
        <Field label="Work email" required>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Password" required>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="spread">
          <Link to="/forgot-password" className="link text-sm">Forgot password?</Link>
        </div>
        <button className="btn btn--primary btn--lg btn--block" type="submit" disabled={login.isPending || !email || !password}>
          {login.isPending && <span className="spinner" aria-hidden />} Sign in
        </button>
      </form>
    </AuthLayout>
  );
}
