import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from './client';
import type { Me } from './types';

export const meKey = ['me'] as const;

/**
 * When the user signs out on purpose, protected pages should send them to the home page, not to
 * /login. The auth guard reads this timestamp; it expires so later visits behave normally.
 */
let signedOutAt = 0;
export const signedOutRecently = () => Date.now() - signedOutAt < 5000;

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      try {
        return await api<Me | null>('/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) => api<Me>('/auth/login', { body }),
    onSuccess: (me) => {
      qc.clear();
      qc.setQueryData(meKey, me);
    },
  });
}

export interface RegisterInput {
  /** Honeypot (spam protection); empty for real users. */
  company_url?: string;
  organizationName: string;
  organizationType: 'factory' | 'supplier' | 'repair_shop';
  fullName: string;
  jobTitle?: string;
  email: string;
  password: string;
  phone?: string;
  addressLine?: string;
  city: string;
  region?: string;
  country: string;
  postalCode?: string;
  latitude: number;
  longitude: number;
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RegisterInput) => api<Me>('/auth/register', { body }),
    onSuccess: (me) => {
      qc.clear();
      qc.setQueryData(meKey, me);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      // Update the session query in place (pages still subscribed to it, such as the landing
      // header, re-render as signed out), then drop every other cached query: no data from the
      // previous account may survive into the next session.
      signedOutAt = Date.now();
      qc.setQueryData(meKey, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
    },
  });
}

export const verifyEmail = (token: string) => api<void>('/auth/verify-email', { body: { token } });
export const resendVerification = () => api<{ sent: boolean; devVerificationUrl?: string }>('/auth/resend-verification', { method: 'POST' });
export const forgotPassword = ({ email, company_url }: { email: string; company_url?: string }) =>
  api<{ sent: boolean; devResetUrl?: string }>('/auth/forgot-password', { body: { email, company_url } });
export const resetPassword = (token: string, password: string) => api<void>('/auth/reset-password', { body: { token, password } });
export const changePassword = (currentPassword: string, newPassword: string) =>
  api<void>('/auth/change-password', { body: { currentPassword, newPassword } });

/** When this business last asked PARTLINK to verify it, and when it may ask again. */
export interface VerificationRequestState {
  lastRequestedAt: string | null;
  nextAllowedAt: string | null;
}

const verificationRequestKey = ['verification-request'] as const;

export function useVerificationRequest(enabled: boolean) {
  return useQuery({
    queryKey: verificationRequestKey,
    queryFn: () => api<VerificationRequestState>('/organizations/me/verification-request'),
    enabled,
  });
}

/** Emails the PARTLINK administrators and sends the requester a confirmation. */
export function useRequestVerification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<VerificationRequestState>('/organizations/me/verification-request', { method: 'POST' }),
    onSuccess: (state) => {
      qc.setQueryData(verificationRequestKey, state);
      // A rejected business goes back to "pending" once it asks again.
      void qc.invalidateQueries({ queryKey: meKey });
    },
    onError: () => void qc.invalidateQueries({ queryKey: verificationRequestKey }),
  });
}
