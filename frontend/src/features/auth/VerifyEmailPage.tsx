import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { verifyEmail } from '../../api/auth';
import { Alert, LoadingBlock } from '../../components/ui/States';
import { AuthLayout } from './AuthLayout';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState<'pending' | 'ok' | 'error'>(token ? 'pending' : 'error');
  const [message, setMessage] = useState('The verification link is missing its token.');
  const qc = useQueryClient();
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verifyEmail(token)
      .then(() => {
        setState('ok');
        void qc.invalidateQueries({ queryKey: ['me'] });
      })
      .catch((e: Error) => {
        setState('error');
        setMessage(e.message);
      });
  }, [token, qc]);

  return (
    <AuthLayout title="Email verification">
      {state === 'pending' && <LoadingBlock label="Verifying your email address…" />}
      {state === 'ok' && (
        <div className="stack">
          <Alert tone="success" title="Email address verified">You can now create requests and submit quotations.</Alert>
          <Link to="/app" className="btn btn--primary btn--block">Continue to PARTLINK</Link>
        </div>
      )}
      {state === 'error' && (
        <div className="stack">
          <Alert tone="danger" title="Verification failed">{message}</Alert>
          <p className="text-sm text-muted">Sign in and use “Resend verification email” to get a new link.</p>
          <Link to="/login" className="btn btn--block">Go to sign in</Link>
        </div>
      )}
    </AuthLayout>
  );
}
