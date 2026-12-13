import { and, eq, gt, gte, inArray, isNull, like, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  inventoryImages,
  inventoryItems,
  inventorySpecs,
  organizations,
  type Condition,
  type InventoryItem,
  type InventorySpec,
  type Organization,
} from '../../db/schema.js';
import { boundingBox, distanceKm, type LatLng } from '../../lib/geo.js';
import { stockConfidence, type StockConfidence } from '../inventory/stock.js';
import { looksLikePartNumber, normalizeManufacturer, normalizePartNumber, tokenCoverage, tokenize } from './normalize.js';
import { compareSpec, type NormalizedSpec, type SpecComparison } from './specs.js';

/**
 * Match tiers, strongest first. Tiers are a technical statement, not a score:
 *  - exact          Same normalized manufacturer part number; no stated spec conflicts.
 *  - specification  Different/unknown part number, but every required spec is stated and satisfied.
 *  - alternative    Nothing conflicts, but compatibility is not established (missing specs,
 *                   related part number, different manufacturer). Must be verified by the buyer.
 *  - text           Name/category similarity only. Compatibility not assessed.
 * Any listing with a stated spec that violates a requirement is excluded, whatever its name.
 */
export type MatchTier = 'exact' | 'specification' | 'alternative' | 'text';
export const TIER_ORDER: MatchTier[] = ['exact', 'specification', 'alternative', 'text'];

export interface MatchQuery {
  text?: string | null;
  partNumber?: string | null;
  manufacturer?: string | null;
  category?: string | null;
  specs: NormalizedSpec[];
  conditions?: Condition[];
  quantity?: number | null;
  requireFullQuantity?: boolean;
  origin?: LatLng | null;
  maxDistanceKm?: number | null;
  excludeOrgId?: string | null;
  verifiedOnly?: boolean;
  confirmedStockOnly?: boolean;
  sort?: 'relevance' | 'distance' | 'price' | 'freshness';
  limit?: number;
}

/** Ranking weights within a tier. Tier always dominates (see TIER_BASE). */
export interface RankingWeights {
  distance: number;
  freshness: number;
  quantity: number;
  verified: number;
  textSimilarity: number;
}

export const DEFAULT_WEIGHTS: RankingWeights = {
  distance: 1,
  freshness: 0.6,
  quantity: 0.5,
  verified: 0.3,
  textSimilarity: 0.5,
};

const TIER_BASE: Record<MatchTier, number> = { exact: 4000, specification: 3000, alternative: 2000, text: 1000 };
const DISTANCE_HORIZON_KM = 500;
const CANDIDATE_LIMIT = 600;

export interface MatchReason {
  kind: 'match' | 'warning' | 'info';
  text: string;
}

export interface MatchResult {
  tier: MatchTier;
  score: number;
  distanceKm: number | null;
  stockConfidence: StockConfidence;
  reasons: MatchReason[];
  specComparison: SpecComparison[];
  item: {
    id: string;
    name: string;
    manufacturer: string | null;
    partNumber: string | null;
    modelNumber: string | null;
    category: string;
    condition: Condition;
    conditionNotes: string | null;
    quantityFree: number;
    minOrderQuantity: number;
    unit: string;
    priceMinor: number | null;
    currency: string;
    status: InventoryItem['status'];
    lastVerifiedAt: Date | null;
    imageFile: string | null;
    specs: { key: string; label: string; value: string; unit: string | null }[];
  };
  supplier: {
    id: string;
    name: string;
    type: Organization['type'];
    verificationStatus: Organization['verificationStatus'];
    city: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    phone: string | null;
    industrialArea: string | null;
  };
}

export interface MatchOutcome {
  results: MatchResult[];
  counts: Record<MatchTier, number>;
  excluded: { itemId: string; name: string; supplier: string; reason: string }[];
  excludedCount: number;
  candidatesConsidered: number;
}

export class EmptyQueryError extends Error {}

export async function findMatches(query: MatchQuery, weights: RankingWeights = DEFAULT_WEIGHTS): Promise<MatchOutcome> {
  const text = query.text?.trim() || null;
  const qPn =
    normalizePartNumber(query.partNumber) ?? (text && looksLikePartNumber(text) ? normalizePartNumber(text) : null);
  const qMfr = normalizeManufacturer(query.manufacturer);
  const qTokens = tokenize([text, query.partNumber].filter(Boolean).join(' '));
  const hasSpecs = query.specs.length > 0;

  if (!qPn && qTokens.length === 0 && !query.category && !hasSpecs) {
    throw new EmptyQueryError('Enter a part number, a description, a category or at least one specification.');
  }

  /* ---------- 1. Candidate retrieval (SQL): only network-visible, free stock ---------- */
  const filters: (SQL | undefined)[] = [
    eq(inventoryItems.visibility, 'network'),
    isNull(inventoryItems.archivedAt),
    ne(inventoryItems.status, 'unavailable'),
    gt(sql`${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}`, 0),
    isNull(organizations.suspendedAt),
    ne(organizations.type, 'platform'),
  ];
  if (query.excludeOrgId) filters.push(ne(inventoryItems.organizationId, query.excludeOrgId));
  if (query.category) filters.push(eq(inventoryItems.category, query.category));
  if (query.conditions?.length) filters.push(inArray(inventoryItems.condition, query.conditions));
  if (query.verifiedOnly) filters.push(eq(organizations.verificationStatus, 'verified'));
  if (query.origin && query.maxDistanceKm) {
    const bb = boundingBox(query.origin, query.maxDistanceKm);
    filters.push(
      gte(organizations.latitude, bb.minLat),
      lte(organizations.latitude, bb.maxLat),
      gte(organizations.longitude, bb.minLng),
      lte(organizations.longitude, bb.maxLng),
    );
  }

  // Recall: part number, related part numbers, any query token, or (when given) the category/specs.
  const recall: SQL[] = [];
  if (qPn) {
    recall.push(eq(inventoryItems.partNumberNormalized, qPn));
    if (qPn.length >= 4) recall.push(like(inventoryItems.partNumberNormalized, `%${qPn}%`));
  }
  for (const t of qTokens.slice(0, 6)) {
    // Tokens are [a-z0-9.] only, so they contain no LIKE wildcards.
    const pattern = `%${t}%`;
    recall.push(
      like(sql`lower(${inventoryItems.name})`, pattern),
      like(sql`lower(coalesce(${inventoryItems.modelNumber}, ''))`, pattern),
      like(sql`lower(coalesce(${inventoryItems.description}, ''))`, pattern),
    );
  }
  if (query.category || (hasSpecs && recall.length === 0)) recall.push(sql`1 = 1`);
  filters.push(or(...recall));

  const rows = await db
    .select({ item: inventoryItems, org: organizations })
    .from(inventoryItems)
    .innerJoin(organizations, eq(organizations.id, inventoryItems.organizationId))
    .where(and(...filters))
    .limit(CANDIDATE_LIMIT);

  const ids = rows.map((r) => r.item.id);
  const [specRows, imageRows] = ids.length
    ? await Promise.all([
        db.select().from(inventorySpecs).where(inArray(inventorySpecs.itemId, ids)),
        db
          .select({ itemId: inventoryImages.itemId, fileName: inventoryImages.fileName })
          .from(inventoryImages)
          .where(inArray(inventoryImages.itemId, ids))
          .orderBy(inventoryImages.createdAt),
      ])
    : [[], []];
  const specsByItem = groupBy(specRows, (s) => s.itemId);
  const imageByItem = new Map<string, string>();
  for (const img of imageRows) if (!imageByItem.has(img.itemId)) imageByItem.set(img.itemId, img.fileName);

  /* ---------- 2. Classification, constraints and explanations ---------- */
  const results: MatchResult[] = [];
  const excluded: MatchOutcome['excluded'] = [];
  const exclude = (item: InventoryItem, org: Organization, reason: string) =>
    excluded.push({ itemId: item.id, name: item.name, supplier: org.name, reason });

  for (const { item, org } of rows) {
    const reasons: MatchReason[] = [];
    const itemSpecs = specsByItem.get(item.id) ?? [];
    const free = item.quantityAvailable - item.quantityReserved;

    // Distance (hard constraint when a radius is given)
    const dist =
      query.origin && org.latitude != null && org.longitude != null
        ? round1(distanceKm(query.origin, { lat: org.latitude, lng: org.longitude }))
        : null;
    if (query.maxDistanceKm && (dist === null || dist > query.maxDistanceKm)) continue;

    // Technical specifications: a stated conflict excludes the listing.
    const comparisons = query.specs.map((req) => compareSpec(req, findSpec(itemSpecs, req.key)));
    const conflicts = comparisons.filter((c) => c.result === 'conflict');
    if (conflicts.length) {
      exclude(
        item,
        org,
        conflicts.map((c) => `${c.label}: listed ${c.listed ?? '—'}, required ${c.required}`).join('; '),
      );
      continue;
    }
    const allSpecsMatch = hasSpecs && comparisons.every((c) => c.result === 'match');
    const unresolved = comparisons.filter((c) => c.result === 'missing' || c.result === 'unknown');

    // Identity signals
    const pnExact = Boolean(qPn && item.partNumberNormalized === qPn);
    const pnRelated =
      !pnExact &&
      Boolean(
        qPn &&
          qPn.length >= 4 &&
          item.partNumberNormalized &&
          item.partNumberNormalized.length >= 4 &&
          (item.partNumberNormalized.includes(qPn) || qPn.includes(item.partNumberNormalized)),
      );
    const iMfr = item.manufacturerNormalized;
    const mfrConflict = Boolean(qMfr && iMfr && qMfr !== iMfr);
    const textScore = tokenCoverage(qTokens, `${item.name} ${item.partNumber ?? ''} ${item.modelNumber ?? ''} ${item.description ?? ''}`);

    let tier: MatchTier;
    if (pnExact && !mfrConflict) {
      tier = 'exact';
      reasons.push({ kind: 'match', text: `Manufacturer part number matches (${item.partNumber})` });
      if (qMfr && iMfr) reasons.push({ kind: 'match', text: `Same manufacturer (${item.manufacturer})` });
      else if (qMfr && !iMfr) reasons.push({ kind: 'warning', text: 'Manufacturer not stated on listing' });
    } else if (allSpecsMatch && (query.category || pnRelated || pnExact)) {
      tier = 'specification';
      reasons.push({ kind: 'match', text: `Meets all ${comparisons.length} specified constraints` });
      if (qPn && item.partNumber) reasons.push({ kind: 'info', text: `Different part number (${item.partNumber}) — not a verified equivalent` });
      if (mfrConflict) reasons.push({ kind: 'info', text: `Different manufacturer (${item.manufacturer ?? 'not stated'})` });
    } else if (pnExact && mfrConflict) {
      tier = 'alternative';
      reasons.push({
        kind: 'warning',
        text: `Same part number from a different manufacturer (${item.manufacturer}) — confirm cross-reference`,
      });
    } else if (pnRelated || (hasSpecs && comparisons.some((c) => c.result === 'match'))) {
      tier = 'alternative';
      if (pnRelated) {
        reasons.push({ kind: 'warning', text: `Related part number (${item.partNumber}) — variant may differ (seals, fit, rating)` });
      }
      const matched = comparisons.filter((c) => c.result === 'match').length;
      if (hasSpecs) reasons.push({ kind: 'info', text: `${matched} of ${comparisons.length} required specifications confirmed` });
    } else {
      // Name or category similarity only.
      if (qTokens.length > 0 && textScore < 0.5 && !query.category) continue;
      tier = 'text';
      reasons.push({
        kind: 'info',
        text: query.category && textScore === 0 ? `Listed in ${item.category}` : 'Description similarity only — compatibility not assessed',
      });
    }

    if (unresolved.length) {
      reasons.push({
        kind: 'warning',
        text: `Unconfirmed: ${unresolved.map((c) => c.label).join(', ')}${unresolved.some((c) => c.result === 'missing') ? ' (not stated)' : ''}`,
      });
    }

    // Quantity
    if (query.quantity) {
      if (free < query.quantity) {
        if (query.requireFullQuantity) {
          exclude(item, org, `Only ${free} ${item.unit} free; ${query.quantity} required`);
          continue;
        }
        reasons.push({ kind: 'warning', text: `Partial quantity: ${free} of ${query.quantity} ${item.unit} free` });
      } else {
        reasons.push({ kind: 'match', text: `${free} ${item.unit} free — covers required ${query.quantity}` });
      }
      if (query.quantity < item.minOrderQuantity) {
        reasons.push({ kind: 'warning', text: `Minimum order is ${item.minOrderQuantity} ${item.unit}` });
      }
    }

    // Stock freshness — never present stale data as confirmed availability.
    const confidence = stockConfidence(item);
    if (query.confirmedStockOnly && confidence.level !== 'confirmed') {
      exclude(item, org, 'Stock not recently confirmed');
      continue;
    }
    reasons.push({ kind: confidence.level === 'confirmed' ? 'match' : 'warning', text: confidence.label });

    if (org.verificationStatus === 'verified') reasons.push({ kind: 'info', text: 'Verified business' });
    else reasons.push({ kind: 'warning', text: 'Business not yet verified by PARTLINK' });

    if (item.condition !== 'new') {
      reasons.push({ kind: 'info', text: `${item.condition === 'used' ? 'Used' : 'Refurbished'} part${item.conditionNotes ? ` — ${item.conditionNotes}` : ''}` });
    }

    // Score within tier
    const distanceScore = dist === null ? 0 : 100 * (1 - Math.min(dist, DISTANCE_HORIZON_KM) / DISTANCE_HORIZON_KM);
    const score =
      TIER_BASE[tier] +
      weights.distance * distanceScore +
      weights.freshness * (confidence.level === 'confirmed' ? 100 : confidence.level === 'aging' ? 40 : 0) +
      weights.quantity * (query.quantity ? (free >= query.quantity ? 100 : (100 * free) / query.quantity) : 50) +
      weights.verified * (org.verificationStatus === 'verified' ? 100 : 0) +
      weights.textSimilarity * 100 * textScore;

    results.push({
      tier,
      score: Math.round(score),
      distanceKm: dist,
      stockConfidence: confidence,
      reasons,
      specComparison: comparisons,
      item: {
        id: item.id,
        name: item.name,
        manufacturer: item.manufacturer,
        partNumber: item.partNumber,
        modelNumber: item.modelNumber,
        category: item.category,
        condition: item.condition,
        conditionNotes: item.conditionNotes,
        quantityFree: free,
        minOrderQuantity: item.minOrderQuantity,
        unit: item.unit,
        priceMinor: item.priceMinor,
        currency: item.currency,
        status: item.status,
        lastVerifiedAt: item.lastVerifiedAt,
        imageFile: imageByItem.get(item.id) ?? null,
        specs: itemSpecs.map((s) => ({ key: s.key, label: s.label, value: s.valueText, unit: s.unit })),
      },
      supplier: {
        id: org.id,
        name: org.name,
        type: org.type,
        verificationStatus: org.verificationStatus,
        city: org.city,
        country: org.country,
        latitude: org.latitude,
        longitude: org.longitude,
        /** Business phone, so a buyer with a stopped line can call straight away. */
        phone: org.phone,
        industrialArea: org.industrialArea,
      },
    });
  }

  /* ---------- 3. Ordering: tier first, then the chosen sort ---------- */
  const sort = query.sort ?? 'relevance';
  const tierIdx = (t: MatchTier) => TIER_ORDER.indexOf(t);
  results.sort((a, b) => {
    const t = tierIdx(a.tier) - tierIdx(b.tier);
    if (t !== 0) return t;
    switch (sort) {
      case 'distance':
        return nullsLast(a.distanceKm, b.distanceKm) || b.score - a.score;
      case 'price':
        return nullsLast(a.item.priceMinor, b.item.priceMinor) || b.score - a.score;
      case 'freshness':
        return (b.item.lastVerifiedAt?.getTime() ?? 0) - (a.item.lastVerifiedAt?.getTime() ?? 0) || b.score - a.score;
      default:
        return b.score - a.score;
    }
  });

  const limit = query.limit ?? 100;
  const counts: Record<MatchTier, number> = { exact: 0, specification: 0, alternative: 0, text: 0 };
  for (const r of results) counts[r.tier]++;

  return {
    results: results.slice(0, limit),
    counts,
    excluded: excluded.slice(0, 25),
    excludedCount: excluded.length,
    candidatesConsidered: rows.length,
  };
}

function findSpec(specs: InventorySpec[], key: string) {
  return specs.find((s) => s.key === key);
}

function groupBy<T>(list: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const arr = m.get(k);
    if (arr) arr.push(x);
    else m.set(k, [x]);
  }
  return m;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
function nullsLast(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}
