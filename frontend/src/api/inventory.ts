import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPaged } from './client';
import type { InventoryItem, Spec } from './types';

export interface InventoryFilters {
  q?: string;
  category?: string;
  condition?: string;
  status?: string;
  stale?: 'true';
  sort?: 'updated' | 'name' | 'quantity' | 'verified';
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export function useInventory(filters: InventoryFilters) {
  return useQuery({
    queryKey: ['inventory', filters],
    queryFn: () => apiPaged<InventoryItem>('/inventory', { ...filters }),
    placeholderData: keepPreviousData,
  });
}

export function useInventorySummary() {
  return useQuery({
    queryKey: ['inventory', 'summary'],
    queryFn: () =>
      api<{ byStatus: { status: string; items: number; units: number; reserved: number }[]; staleCount: number }>('/inventory/summary'),
  });
}

export function useInventoryItem(id: string | undefined) {
  return useQuery({ queryKey: ['inventory', 'item', id], queryFn: () => api<InventoryItem>(`/inventory/${id}`), enabled: !!id });
}

export interface ItemInput {
  name: string;
  manufacturer?: string | null;
  partNumber?: string | null;
  modelNumber?: string | null;
  sku?: string | null;
  category: string;
  description?: string | null;
  condition: string;
  conditionNotes?: string | null;
  quantityAvailable: number;
  minOrderQuantity: number;
  unit: string;
  price?: number | null;
  currency: string;
  visibility: 'network' | 'private';
  storageLocation?: string | null;
  specs: Omit<Spec, 'id' | 'key'>[];
  confirmStock?: boolean;
  markUnavailable?: boolean;
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['inventory'] });
}

export function useSaveItem(id?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: Partial<ItemInput>) =>
      id ? api<InventoryItem>(`/inventory/${id}`, { method: 'PATCH', body }) : api<InventoryItem>('/inventory', { body }),
    onSuccess: invalidate,
  });
}

export function useVerifyStock() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api<InventoryItem>(`/inventory/${id}/verify`, { method: 'POST' }), onSuccess: invalidate });
}

export function useArchiveItem() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api<void>(`/inventory/${id}`, { method: 'DELETE' }), onSuccess: invalidate });
}

/** Uploads one photo to an item (used right after creating a part, before its page exists). */
export const uploadItemImage = (id: string, file: File) => {
  const form = new FormData();
  form.append('image', file);
  return api<InventoryItem>(`/inventory/${id}/images`, { method: 'POST', form });
};

export function useUploadImage(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return api<InventoryItem>(`/inventory/${id}/images`, { method: 'POST', form });
    },
    onSuccess: invalidate,
  });
}

export function useDeleteImage(id: string) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (imageId: string) => api<void>(`/inventory/${id}/images/${imageId}`, { method: 'DELETE' }), onSuccess: invalidate });
}

export const reportListing = (id: string, reason: string, details: string) =>
  api<{ id: string }>(`/inventory/${id}/report`, { body: { reason, details } });

/* Import */
export interface ImportField {
  key: string;
  label: string;
  required: boolean;
}
export type RawRow = Record<string, string>;
export interface ParsedFile {
  fileName: string;
  headers: string[];
  rows: RawRow[];
  suggestedMapping: Record<string, string>;
  /** Present for register photo scans: rows (numbered like the error report) the reader was unsure about. */
  unclearRows?: number[];
  notes?: string;
}
export interface RowError {
  row: number;
  field: string;
  message: string;
}
export interface ValidationResult {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: RowError[];
  preview: (ItemInput & { row: number })[];
}

export const importFields = () => api<{ fields: ImportField[]; maxRows: number; scanEnabled: boolean; maxScanPages: number }>('/inventory/import/fields');
export const scanRegisterPhotos = (photos: Blob[]) => {
  const form = new FormData();
  photos.forEach((p, i) => form.append('photos', p, `page-${i + 1}.jpg`));
  return api<ParsedFile>('/inventory/import/scan', { method: 'POST', form });
};
export const parseImportFile = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return api<ParsedFile>('/inventory/import/parse', { method: 'POST', form });
};
export const validateImport = (body: { rows: RawRow[]; mapping: Record<string, string>; defaultCurrency: string }) =>
  api<ValidationResult>('/inventory/import/validate', { body });
export const commitImport = (body: { rows: RawRow[]; mapping: Record<string, string>; defaultCurrency: string; confirmStock: boolean }) =>
  api<{ created: number; updated: number; skipped: number; errors: RowError[] }>('/inventory/import/commit', { body });
