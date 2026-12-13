import { useEffect, useState } from 'react';
import { useRequestVerification, useVerificationRequest } from '../../api/auth';
import { relative } from '../../lib/format';
import { useToast } from '../ui/Toast';

/**
 * "Request verification" for a business awaiting review: emails the PARTLINK team and confirms to the
 * requester. After sending it shows when, and offers "Resend" once the cooldown has passed.
 */
export function VerificationRequest({ enabled = true }: { enabled?: boolean }) {
  const toast = useToast();
  const { data, isLoading } = useVerificationRequest(enabled);
  const request = useRequestVerification();
  // Re-render every 15 s so the countdown and "sent … ago" stay current.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!data?.lastRequestedAt) return;
    const t = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(t);
  }, [data?.lastRequestedAt]);

  if (!enabled || isLoading) return null;

  const waitMs = data?.nextAllowedAt ? Date.parse(data.nextAllowedAt) - Date.now() : 0;
  const coolingDown = waitMs > 0;
  const minutes = Math.max(1, Math.ceil(waitMs / 60_000));

  const send = () =>
    request.mutate(undefined, {
      onSuccess: () => toast.success('Request sent. The PARTLINK team has been emailed, and a confirmation is on its way to you.'),
      onError: (e) => toast.error(e),
    });

  return (
    <span className="verification-request">
      {data?.lastRequestedAt && <span>Request sent {relative(data.lastRequestedAt)}.</span>}
      {coolingDown ? (
        <span className="verification-request__wait">You can resend in {minutes} min.</span>
      ) : (
        <button type="button" className="link-btn" onClick={send} disabled={request.isPending}>
          {request.isPending ? 'Sending…' : data?.lastRequestedAt ? 'Resend request' : 'Request verification by email'}
        </button>
      )}
    </span>
  );
}
