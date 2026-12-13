import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { Condition, OrgType, StockConfidence, StockStatus, Verification } from './types';

/** What a scanned QR label shows. Extra fields depend on who is looking (see the parts route). */
export interface ScannedPart {
  viewer: 'owner' | 'member' | 'public';
  code: string;
  name: string;
  manufacturer: string | null;
  partNumber: string | null;
  modelNumber: string | null;
  category: string;
  description: string | null;
  condition: Condition;
  conditionNotes: string | null;
  unit: string;
  status: StockStatus;
  inStock: boolean;
  stockConfidence: StockConfidence;
  lastVerifiedAt: string | null;
  archived: boolean;
  specs: { label: string; value: string; unit: string | null }[];
  images: { id: string; url: string }[];
  supplier: { id: string; name: string; type: OrgType; verificationStatus: Verification; city: string | null; region: string | null; country: string | null };
  // Signed-in members and the owner:
  itemId?: string;
  quantityFree?: number;
  minOrderQuantity?: number;
  priceMinor?: number | null;
  currency?: string;
  // Owner only:
  sku?: string | null;
  storageLocation?: string | null;
  quantityAvailable?: number;
  quantityReserved?: number;
}

export function useScannedPart(code: string) {
  return useQuery({
    queryKey: ['part-scan', code.toUpperCase()],
    queryFn: () => api<ScannedPart>(`/parts/${encodeURIComponent(code)}`),
    retry: false,
  });
}
