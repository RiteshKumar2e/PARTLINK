import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type { OrgType } from './types';

/** An industrial area on PARTLINK and how far it has got. */
export interface IndustrialArea {
  name: string;
  businesses: number;
  factories: number;
  suppliers: number;
  repairShops: number;
  listings: number;
  unitsFree: number;
}

export function useAreas() {
  return useQuery({ queryKey: ['areas'], queryFn: () => api<IndustrialArea[]>('/areas'), staleTime: 5 * 60_000 });
}

/** The business behind an invitation link (?ref=…), for the sign-up page. */
export function useInviter(ref: string | null) {
  return useQuery({
    queryKey: ['areas', 'invite', ref],
    queryFn: () => api<{ name: string; industrialArea: string | null; city: string | null }>(`/areas/invite/${encodeURIComponent(ref!)}`),
    enabled: !!ref,
    retry: false,
  });
}

export interface BusinessInvitations {
  link: string;
  industrialArea: string | null;
  joined: { id: string; name: string; type: OrgType; city: string | null; createdAt: string }[];
  sentToday: number;
  dailyLimit: number;
}

const invitationsKey = ['business-invitations'] as const;

export function useBusinessInvitations() {
  return useQuery({ queryKey: invitationsKey, queryFn: () => api<BusinessInvitations>('/organizations/me/business-invitations') });
}

export function useInviteBusiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; businessName?: string; message?: string }) =>
      api<{ sent: boolean }>('/organizations/me/business-invitations', { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: invitationsKey }),
  });
}
