import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPaged } from './client';
import type { MatchOutcome, ProcurementDetail, ProcurementListItem, ProcurementStatus, QuotationListItem, RequestDetail, RequestListItem } from './types';

export interface SpecQuery {
  label: string;
  value: string;
  unit?: string | null;
  tolerance?: number | null;
}

export interface SearchInput {
  text?: string;
  partNumber?: string;
  manufacturer?: string;
  category?: string;
  specs: SpecQuery[];
  conditions?: string[];
  quantity?: number;
  requireFullQuantity?: boolean;
  maxDistanceKm?: number;
  verifiedOnly?: boolean;
  confirmedStockOnly?: boolean;
  sort?: 'relevance' | 'distance' | 'price' | 'freshness';
}

export function useSearch(input: SearchInput | null) {
  return useQuery({
    queryKey: ['search', input],
    queryFn: () => api<MatchOutcome>('/matching/search', { body: input }),
    enabled: input !== null,
    placeholderData: keepPreviousData,
  });
}

export interface RequestFilters {
  scope: 'mine' | 'incoming';
  status?: string;
  active?: 'true';
  matchedOnly?: 'true';
  urgency?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export function useRequests(filters: RequestFilters, enabled = true) {
  return useQuery({
    queryKey: ['requests', filters],
    queryFn: () => apiPaged<RequestListItem>('/requests', { ...filters }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useRequest(id: string | undefined) {
  return useQuery({ queryKey: ['requests', 'detail', id], queryFn: () => api<RequestDetail>(`/requests/${id}`), enabled: !!id });
}

export function useRequestMatches(id: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: ['requests', 'matches', id], queryFn: () => api<MatchOutcome>(`/requests/${id}/matches`), enabled: !!id && enabled });
}

export interface CreateRequestInput {
  title: string;
  partName: string;
  manufacturer?: string | null;
  partNumber?: string | null;
  category: string;
  quantity: number;
  urgency: string;
  requiredBy: string;
  machineInfo?: string | null;
  fulfilmentPreference: string;
  acceptableConditions: string[];
  maxDistanceKm?: number | null;
  notes?: string | null;
  specs: SpecQuery[];
}

function useInvalidateWorkflow() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['requests'] });
    void qc.invalidateQueries({ queryKey: ['quotations'] });
    void qc.invalidateQueries({ queryKey: ['procurements'] });
    void qc.invalidateQueries({ queryKey: ['inventory'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['analytics'] });
  };
}

export function useCreateRequest() {
  const invalidate = useInvalidateWorkflow();
  return useMutation({ mutationFn: (body: CreateRequestInput) => api<RequestDetail>('/requests', { body }), onSuccess: invalidate });
}

export function useCancelRequest(id: string) {
  const invalidate = useInvalidateWorkflow();
  return useMutation({ mutationFn: (reason: string) => api<RequestDetail>(`/requests/${id}/cancel`, { body: { reason } }), onSuccess: invalidate });
}

export interface QuotationInput {
  inventoryItemId?: string | null;
  partDescription: string;
  manufacturer?: string | null;
  partNumber?: string | null;
  condition: string;
  quantity: number;
  unitPrice: number;
  currency: string;
  confirmAvailability: boolean;
  fulfilmentMethod: string;
  leadTimeNote?: string | null;
  terms?: string | null;
  validUntil: string;
}

export function useSubmitQuotation(requestId: string) {
  const invalidate = useInvalidateWorkflow();
  return useMutation({ mutationFn: (body: QuotationInput) => api(`/requests/${requestId}/quotations`, { body }), onSuccess: invalidate });
}

export function useQuotationAction() {
  const invalidate = useInvalidateWorkflow();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: 'accept' | 'reject' | 'withdraw'; note?: string }) =>
      api<{ procurementId?: string; reference?: string } | undefined>(`/quotations/${id}/${action}`, { body: note ? { note } : {} }),
    onSuccess: invalidate,
  });
}

export function useQuotations(filters: { scope: 'received' | 'submitted'; status?: string; page?: number }, enabled = true) {
  return useQuery({
    queryKey: ['quotations', filters],
    queryFn: () => apiPaged<QuotationListItem>('/quotations', { ...filters, pageSize: 20 }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useProcurements(filters: { role: 'all' | 'buyer' | 'supplier'; status?: string; page?: number }) {
  return useQuery({
    queryKey: ['procurements', filters],
    queryFn: () => apiPaged<ProcurementListItem>('/procurements', { ...filters, pageSize: 20 }),
    placeholderData: keepPreviousData,
  });
}

export function useProcurement(id: string | undefined) {
  return useQuery({ queryKey: ['procurements', 'detail', id], queryFn: () => api<ProcurementDetail>(`/procurements/${id}`), enabled: !!id });
}

export function useProcurementStatus(id: string) {
  const invalidate = useInvalidateWorkflow();
  return useMutation({
    mutationFn: (body: { status: ProcurementStatus; note?: string }) => api<ProcurementDetail>(`/procurements/${id}/status`, { body }),
    onSuccess: invalidate,
  });
}
