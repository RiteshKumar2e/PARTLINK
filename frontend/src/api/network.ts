import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type { NetworkOrg, Notification, OrgAnalytics, OrgProfile, PublicOrg } from './types';

export function useNotifications(unreadOnly = false) {
  return useQuery({
    queryKey: ['notifications', unreadOnly],
    queryFn: () => api<{ items: Notification[]; unreadCount: number }>('/notifications', { query: { unread: unreadOnly, limit: 50 } }),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[] | 'all') => api<void>('/notifications/read', { body: { ids } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useAnalytics(enabled = true) {
  return useQuery({ queryKey: ['analytics'], queryFn: () => api<OrgAnalytics>('/analytics/overview'), enabled });
}

export function useNetwork(params: { radiusKm: number; category?: string; q?: string; type?: string; verifiedOnly?: 'true'; area?: string }) {
  return useQuery({
    queryKey: ['network', params],
    queryFn: () => api<{ origin: { lat: number; lng: number; name: string } | null; radiusKm: number | null; organizations: NetworkOrg[] }>('/organizations/network', { query: params }),
  });
}

export function usePublicOrg(id: string | undefined) {
  return useQuery({ queryKey: ['org', id], queryFn: () => api<PublicOrg>(`/organizations/${id}`), enabled: !!id });
}

export function useMyOrg() {
  return useQuery({ queryKey: ['org', 'me'], queryFn: () => api<OrgProfile>('/organizations/me') });
}

export function useUpdateOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<OrgProfile>) => api<OrgProfile>('/organizations/me', { method: 'PATCH', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['org'] });
      void qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

export function useInviteMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { fullName: string; email: string; jobTitle?: string; memberRole: 'admin' | 'member' }) =>
      api<{ id: string; devInviteUrl?: string }>('/organizations/me/members', { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', 'me'] }),
  });
}

export function useRemoveMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api<void>(`/organizations/me/members/${userId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', 'me'] }),
  });
}
