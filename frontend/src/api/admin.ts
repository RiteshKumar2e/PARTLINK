import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPaged } from './client';
import type { Metric, OrgType, ProcurementListItem, RequestStatus, Urgency, Verification } from './types';

export interface AdminOverview {
  metrics: Metric[];
  monthly: { month: string; requests: number; completed: number }[];
  requestsByStatus: { status: string; n: number }[];
  procurementsByStatus: { status: string; n: number; currency: string; value: number }[];
  channels: { name: string; enabled: boolean; status: string }[];
}

export interface AdminOrg {
  id: string;
  name: string;
  type: OrgType;
  verificationStatus: Verification;
  verificationNote: string | null;
  registrationNumber: string | null;
  city: string | null;
  industrialArea: string | null;
  country: string | null;
  contactEmail: string | null;
  isDemo: boolean;
  suspended: boolean;
  createdAt: string;
  members: number;
  listings: number;
  requests: number;
}

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  memberRole: string;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  disabledAt: string | null;
  orgName: string;
  orgType: OrgType;
}

export interface AdminReport {
  id: string;
  inventoryItemId: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
  itemName: string;
  itemPartNumber: string | null;
  itemVisibility: string;
  ownerOrgName: string;
  reporterOrgName: string;
}

export interface AdminRequest {
  id: string;
  reference: string;
  title: string;
  urgency: Urgency;
  status: RequestStatus;
  quantity: number;
  matchCount: number;
  requiredBy: string;
  createdAt: string;
  buyerName: string;
}

export interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string | null;
  actorOrgName: string | null;
  createdAt: string;
}

export const useAdminOverview = () => useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api<AdminOverview>('/admin/overview') });

export const useAdminOrgs = (q: { q?: string; type?: string; status?: string; page: number }) =>
  useQuery({ queryKey: ['admin', 'orgs', q], queryFn: () => apiPaged<AdminOrg>('/admin/organizations', { ...q, pageSize: 25 }), placeholderData: keepPreviousData });

export const useAdminUsers = (q: { q?: string; page: number }) =>
  useQuery({ queryKey: ['admin', 'users', q], queryFn: () => apiPaged<AdminUser>('/admin/users', { ...q, pageSize: 25 }), placeholderData: keepPreviousData });

export const useAdminReports = (status: string) =>
  useQuery({ queryKey: ['admin', 'reports', status], queryFn: () => apiPaged<AdminReport>('/admin/reports', { status, pageSize: 50 }) });

export const useAdminRequests = (q: { status?: string; page: number }) =>
  useQuery({ queryKey: ['admin', 'requests', q], queryFn: () => apiPaged<AdminRequest>('/admin/requests', { ...q, pageSize: 25 }), placeholderData: keepPreviousData });

export const useAdminProcurements = (page: number) =>
  useQuery({ queryKey: ['admin', 'procurements', page], queryFn: () => apiPaged<ProcurementListItem>('/admin/procurements', { page, pageSize: 25 }) });

export const useAdminAudit = () => useQuery({ queryKey: ['admin', 'audit'], queryFn: () => api<AuditRow[]>('/admin/audit', { query: { limit: 150 } }) });

export function useAdminAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api<void>(`/admin${path}`, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
}
