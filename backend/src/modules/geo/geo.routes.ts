import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { logger } from '../../lib/logger.js';

/**
 * Indian PIN code lookups for address forms, backed by the public India Post directory
 * (api.postalpincode.in). The service sends no CORS headers, so the browser cannot call it directly.
 * Results are cached in memory; a slow or failed lookup returns an empty list instead of an error,
 * because suggestions are a convenience and the user can always type the PIN by hand.
 */
export const geoRouter = Router();

export interface PostOffice {
  pincode: string;
  name: string;
  district: string;
  state: string;
}

const SOURCE = 'https://api.postalpincode.in';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 1000;
const cache = new Map<string, { at: number; data: PostOffice[] }>();

async function lookup(path: string): Promise<PostOffice[]> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  try {
    const res = await fetch(`${SOURCE}${path}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const body = (await res.json()) as Array<{ Status?: string; PostOffice?: Array<Record<string, string | null>> | null }>;
    const offices = body[0]?.Status === 'Success' ? (body[0].PostOffice ?? []) : [];
    const data = offices
      .map((o) => ({ pincode: o.Pincode ?? '', name: o.Name ?? '', district: o.District ?? '', state: o.State ?? '' }))
      .filter((o) => /^\d{6}$/.test(o.pincode));
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(path, { at: Date.now(), data });
    return data;
  } catch (err) {
    logger.warn({ path, err: err instanceof Error ? err.message : err }, 'PIN code lookup failed');
    return [];
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/** GET /api/geo/pincode/831001 → the post offices (area, district, state) sharing that PIN. */
geoRouter.get('/pincode/:pin', async (req, res) => {
  const { pin } = parse(z.object({ pin: z.string().regex(/^\d{6}$/, 'A PIN code has 6 digits.') }), req.params);
  ok(res, await lookup(`/pincode/${pin}`));
});

/** Runs lookups with limited parallelism, to stay polite to the public directory. */
async function lookupMany(paths: string[], concurrency = 8): Promise<PostOffice[]> {
  const out: PostOffice[] = [];
  for (let i = 0; i < paths.length; i += concurrency) {
    const batch = await Promise.all(paths.slice(i, i + concurrency).map(lookup));
    for (const offices of batch) out.push(...offices);
  }
  return out;
}

/** True for the city's own post office: "Jamshedpur", "Ranchi H.O", "Pune City". */
const isCityOffice = (name: string, city: string) => {
  const n = name.toLowerCase().replace(/\s*\(.*\)\s*$/, '').trim();
  const c = city.toLowerCase().trim();
  return n === c || n === `${c} h.o` || n === `${c} ho` || n === `${c} city` || n === `${c} g.p.o.` || n === `${c} gpo`;
};

const PROBE_RANGE = 30;

/** Renamed cities that India Post still lists under the old name. */
const OLD_NAMES: Record<string, string> = {
  gurugram: 'Gurgaon', bengaluru: 'Bangalore', mysuru: 'Mysore', mangaluru: 'Mangalore', belagavi: 'Belgaum',
  kalaburagi: 'Gulbarga', hubballi: 'Hubli', ballari: 'Bellary', tumakuru: 'Tumkur', shivamogga: 'Shimoga',
  prayagraj: 'Allahabad', puducherry: 'Pondicherry', kochi: 'Ernakulam', 'vasco da gama': 'Vasco', 'bokaro steel city': 'Bokaro',
  vadodara: 'Baroda', 'pimpri-chinchwad': 'Pimpri', 'navi mumbai': 'Vashi', 'new delhi': 'New Delhi G.P.O.',
};
const results = new Map<string, { at: number; data: PostOffice[] }>();

/**
 * GET /api/geo/pincodes?q=Jamshedpur&state=Jharkhand → PIN codes for the city, in that state.
 * India Post files most city areas under their own names (Bistupur, Sakchi, Telco…), so a name search
 * alone finds only the head office. When the city's own post office is found, the PINs numbered next to
 * it (same first four digits) are probed too and kept when they are in the same district.
 */
geoRouter.get('/pincodes', async (req, res) => {
  const { q, state } = parse(
    z.object({ q: z.string().trim().min(3).max(60), state: z.string().trim().max(60).optional() }),
    req.query,
  );
  const key = `${q.toLowerCase()}|${state ? norm(state) : ''}`;
  const hit = results.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return ok(res, hit.data);

  const wanted = state ? norm(state) : '';
  const inState = (o: PostOffice) => !wanted || norm(o.state) === wanted;
  const old = OLD_NAMES[q.toLowerCase()];
  const names = old ? [q, old] : [q];
  const named = (await lookupMany(names.map((n) => `/postoffice/${encodeURIComponent(n)}`))).filter(inState);

  // The city's own office; when several places share the name, prefer the one in the district named after the city.
  const candidates = named.filter((o) => names.some((n) => isCityOffice(o.name, n)));
  const inOwnDistrict = candidates.filter((o) => names.some((n) => norm(o.district) === norm(n)));
  const bases = (inOwnDistrict.length ? inOwnDistrict : candidates).slice(0, 2);
  const nearby: PostOffice[] = [];
  for (const base of bases) {
    const prefix = base.pincode.slice(0, 4);
    const pins = Array.from({ length: PROBE_RANGE }, (_, i) => `${prefix}${String(i).padStart(2, '0')}`);
    const found = await lookupMany(pins.filter((p) => p !== base.pincode).map((p) => `/pincode/${p}`));
    nearby.push(...found.filter((o) => inState(o) && norm(o.district) === norm(base.district)));
  }

  const cityDistricts = new Set(bases.map((b) => norm(b.district)));
  const rank = (o: PostOffice) => (cityDistricts.has(norm(o.district)) ? 0 : 1);
  const seen = new Set<string>();
  const data = [...named, ...nearby]
    .filter((o) => {
      const k = `${o.pincode}|${o.name}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    // The city's own district first (its areas), then other places whose names merely contain the text.
    .sort((a, b) => rank(a) - rank(b) || a.pincode.localeCompare(b.pincode) || a.name.localeCompare(b.name))
    .slice(0, 80);
  // Empty answers are not cached: they may come from a temporary outage of the directory.
  if (data.length) {
    if (results.size >= MAX_ENTRIES) results.delete(results.keys().next().value as string);
    results.set(key, { at: Date.now(), data });
  }
  ok(res, data);
});
