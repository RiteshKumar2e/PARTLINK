import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export interface PostOffice {
  pincode: string;
  name: string;
  district: string;
  state: string;
}

/** PIN codes of areas whose name matches the city, limited to the chosen state. */
export function usePincodeSuggestions(city: string, state: string, enabled: boolean) {
  const q = city.trim();
  return useQuery({
    queryKey: ['geo', 'pincodes', q.toLowerCase(), state],
    queryFn: () => api<PostOffice[]>('/geo/pincodes', { query: { q, state } }),
    enabled: enabled && q.length >= 3 && !!state,
    staleTime: Infinity,
    retry: false,
  });
}

/** The areas, district and state that share a 6-digit PIN code. */
export function usePincodeLookup(pin: string, enabled: boolean) {
  return useQuery({
    queryKey: ['geo', 'pincode', pin],
    queryFn: () => api<PostOffice[]>(`/geo/pincode/${pin}`),
    enabled: enabled && /^\d{6}$/.test(pin),
    staleTime: Infinity,
    retry: false,
  });
}
