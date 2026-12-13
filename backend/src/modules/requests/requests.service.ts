import { and, count, desc, eq, exists, inArray, isNull, like, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  inventoryItems,
  organizations,
  partRequests,
  procurements,
  quotations,
  requestMatches,
  requestSpecs,
  type Organization,
  type PartRequest,
  type RequestSpec,
  type RequestStatus,
} from '../../db/schema.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { newId, shortRef } from '../../lib/ids.js';
import { distanceKm } from '../../lib/geo.js';
import { logger } from '../../lib/logger.js';
import { normalizePartNumber } from '../matching/normalize.js';
import { normalizeSpec, type NormalizedSpec } from '../matching/specs.js';
import { findMatches, type MatchQuery } from '../matching/engine.js';
import { entityHistory, recordAudit } from '../audit/audit.service.js';
import { notifyOrgs } from '../notifications/notifications.service.js';
import { releaseStock } from '../inventory/inventory.service.js';
import type { z } from 'zod';
import type { createRequestSchema, listRequestsSchema } from './requests.schemas.js';

export const OPEN_STATUSES: RequestStatus[] = ['open', 'matching', 'quoted'];
export const ACTIVE_STATUSES: RequestStatus[] = ['open', 'matching', 'quoted', 'accepted', 'fulfilment'];

interface Actor {
  userId: string;
  org: Organization;
}

/* ------------------------------ Expiry sweep ------------------------------ */

let lastSweep = 0;

/** Expires overdue requests and lapsed quotations. Cheap, idempotent, throttled. */
export async function sweepExpired(force = false): Promise<void> {
  if (!force && Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  const nowTs = new Date();
  await db
    .update(quotations)
    .set({ status: 'expired', updatedAt: nowTs })
    .where(and(eq(quotations.status, 'submitted'), lt(quotations.validUntil, nowTs)));
  const expired = await db
    .update(partRequests)
    .set({ status: 'expired', closedAt: nowTs, updatedAt: nowTs })
    .where(and(inArray(partRequests.status, OPEN_STATUSES), lt(partRequests.requiredBy, nowTs)))
    .returning({ id: partRequests.id, orgId: partRequests.organizationId, reference: partRequests.reference });
  for (const r of expired) {
    await recordAudit(db, {
      action: 'request.expired',
      entityType: 'request',
      entityId: r.id,
      summary: 'Required-by date passed without an accepted quotation',
    });
    await notifyOrgs(db, [r.orgId], {
      type: 'request.status',
      title: `${r.reference} expired`,
      body: 'The required-by date passed without an accepted quotation.',
      link: `/app/requests/${r.id}`,
    });
  }
  if (expired.length) logger.info({ count: expired.length }, 'Expired overdue requests');
  await escalateUrgentRequests(nowTs);
}

/* ------------------------------- Escalation ------------------------------- */

/**
 * How long an urgent request may wait without any quotation before each escalation step,
 * counted from when the request was raised.
 */
export const ESCALATION_STEPS_MS: Record<'critical' | 'high', [number, number]> = {
  critical: [30 * 60_000, 90 * 60_000],
  high: [2 * 3_600_000, 6 * 3_600_000],
};
const MAX_ESCALATED_RADIUS_KM = 1000;

/**
 * A part found in a day may already be too late. Critical and high-urgency requests that have no quotation
 * after the times above are escalated, at most twice:
 *  1. the search radius doubles, newly matching businesses are alerted, earlier matches get a reminder;
 *  2. the radius doubles again and businesses with alternative parts are asked too.
 * Every alert goes out by email and, when configured, WhatsApp or SMS. The buyer is told what was done.
 */
export async function escalateUrgentRequests(now = new Date()): Promise<number> {
  const candidates = await db
    .select()
    .from(partRequests)
    .where(
      and(
        inArray(partRequests.status, OPEN_STATUSES),
        inArray(partRequests.urgency, ['critical', 'high']),
        lt(partRequests.escalationLevel, 2),
        sql`not exists (select 1 from ${quotations} where ${quotations.requestId} = ${partRequests.id})`,
      ),
    );
  let escalated = 0;
  for (const req of candidates) {
    const level = req.escalationLevel;
    const wait = ESCALATION_STEPS_MS[req.urgency as 'critical' | 'high'][level];
    if (wait === undefined || now.getTime() - req.createdAt.getTime() < wait) continue;
    try {
      if (await escalateRequest(req, level + 1)) escalated++;
    } catch (err) {
      logger.error({ err, requestId: req.id }, 'Request escalation failed');
    }
  }
  if (escalated) logger.info({ count: escalated }, 'Escalated urgent requests without quotations');
  return escalated;
}

async function escalateRequest(req: PartRequest, level: number): Promise<boolean> {
  const radiusKm = req.maxDistanceKm ? Math.min(req.maxDistanceKm * 2, MAX_ESCALATED_RADIUS_KM) : null;
  // Claim this step first, so two concurrent sweeps cannot escalate the same request twice.
  const claimed = await db
    .update(partRequests)
    .set({ escalationLevel: level, lastEscalatedAt: new Date(), maxDistanceKm: radiusKm, updatedAt: new Date() })
    .where(and(eq(partRequests.id, req.id), eq(partRequests.escalationLevel, level - 1)));
  if (claimed.rowsAffected !== 1) return false;

  const [specs, buyer, earlier] = await Promise.all([
    db.select().from(requestSpecs).where(eq(requestSpecs.requestId, req.id)),
    db.query.organizations.findFirst({ where: eq(organizations.id, req.organizationId) }),
    db.selectDistinct({ orgId: requestMatches.organizationId }).from(requestMatches).where(eq(requestMatches.requestId, req.id)),
  ]);
  if (!buyer) return false;
  const alreadyAlerted = new Set(earlier.map((e) => e.orgId));
  const outcome = await findMatches(requestToQuery({ ...req, maxDistanceKm: radiusKm }, specs, buyer));
  const routed = outcome.results.filter((r) => r.tier !== 'text');
  const strong = new Set(routed.filter((r) => r.tier === 'exact' || r.tier === 'specification').map((r) => r.supplier.id));
  const alternative = new Set(routed.filter((r) => r.tier === 'alternative').map((r) => r.supplier.id).filter((o) => !strong.has(o)));
  const newStrong = [...strong].filter((o) => !alreadyAlerted.has(o));
  const altToAsk = level >= 2 ? [...alternative].filter((o) => !alreadyAlerted.has(o)) : [];
  const reminded = [...alreadyAlerted];
  const needBy = req.requiredBy.toISOString().slice(0, 10);
  const label = req.urgency === 'critical' ? 'Critical' : 'Urgent';
  const radiusText = radiusKm ? `${radiusKm} km` : 'any distance';

  await db.transaction(async (tx) => {
    for (const r of routed) {
      await tx
        .insert(requestMatches)
        .values({ id: newId(), requestId: req.id, organizationId: r.supplier.id, inventoryItemId: r.item.id, tier: r.tier, distanceKm: r.distanceKm })
        .onConflictDoNothing();
    }
    await tx
      .update(partRequests)
      .set({ matchCount: Math.max(req.matchCount, routed.length), status: req.status === 'open' && routed.length > 0 ? 'matching' : req.status })
      .where(eq(partRequests.id, req.id));
    await recordAudit(tx, {
      action: 'request.escalated',
      entityType: 'request',
      entityId: req.id,
      summary: `No quotation yet: escalation ${level}, search widened to ${radiusText}; ${newStrong.length + altToAsk.length} new business(es) alerted, ${reminded.length} reminded`,
      metadata: { level, radiusKm, newStrong: newStrong.length, alternatives: altToAsk.length, reminded: reminded.length },
    });
    const urgentAlert = { email: true, sms: true } as const;
    await notifyOrgs(tx, newStrong, {
      type: 'request.matched',
      title: `${label} request matches your stock: ${req.partName}`,
      body: `${buyer.name} needs ${req.quantity} by ${needBy} and has no quotation yet. Reference ${req.reference}.`,
      link: `/app/requests/${req.id}`,
      ...urgentAlert,
    });
    await notifyOrgs(tx, altToAsk, {
      type: 'request.matched',
      title: `Could your part replace this? ${req.partName} needed urgently`,
      body: `${buyer.name} has a line waiting for ${req.quantity} × ${req.partName}. Your listing may be a suitable alternative. Reference ${req.reference}.`,
      link: `/app/requests/${req.id}`,
      ...urgentAlert,
    });
    await notifyOrgs(tx, reminded, {
      type: 'request.matched',
      title: `Still needed: ${req.partName} (${req.reference})`,
      body: `${buyer.name} has no quotation yet and needs ${req.quantity} by ${needBy}. A quick quote or a call could restart their line.`,
      link: `/app/requests/${req.id}`,
      ...urgentAlert,
    });
    const alerted = newStrong.length + altToAsk.length;
    await notifyOrgs(tx, [buyer.id], {
      type: 'request.status',
      title: `${req.reference}: no quotation yet, search widened`,
      body:
        `PARTLINK widened the search to ${radiusText}` +
        (alerted ? ` and alerted ${alerted} more business${alerted === 1 ? '' : 'es'}` : '') +
        (reminded.length ? `, and reminded ${reminded.length} that already match` : '') +
        '. Open the request to see matching businesses and call them directly.',
      link: `/app/requests/${req.id}`,
      email: true,
    });
  });
  return true;
}

/* ------------------------------ Matching glue ----------------------------- */

export function specsToNormalized(specs: RequestSpec[]): NormalizedSpec[] {
  return specs.map((s) => ({
    key: s.key,
    label: s.label,
    valueText: s.valueText,
    valueNum: s.valueNum,
    unit: s.unit,
    canonicalValue: s.canonicalValue,
    canonicalUnit: s.canonicalUnit,
    tolerance: s.tolerance,
  }));
}

export function requestToQuery(req: PartRequest, specs: RequestSpec[], buyer: Organization): MatchQuery {
  return {
    text: req.partName,
    partNumber: req.partNumber,
    manufacturer: req.manufacturer,
    category: req.category,
    specs: specsToNormalized(specs),
    conditions: req.acceptableConditions,
    quantity: req.quantity,
    origin: buyer.latitude != null && buyer.longitude != null ? { lat: buyer.latitude, lng: buyer.longitude } : null,
    maxDistanceKm: req.maxDistanceKm,
    excludeOrgId: req.organizationId,
    limit: 100,
  };
}

/* --------------------------------- Create --------------------------------- */

export async function createRequest(input: z.output<typeof createRequestSchema>, actor: Actor) {
  const id = newId();
  const reference = shortRef('REQ');
  const normalizedSpecs = input.specs.map((s) => normalizeSpec(s));

  await db.transaction(async (tx) => {
    await tx.insert(partRequests).values({
      id,
      reference,
      organizationId: actor.org.id,
      createdBy: actor.userId,
      title: input.title,
      partName: input.partName,
      manufacturer: input.manufacturer,
      partNumber: input.partNumber,
      partNumberNormalized: normalizePartNumber(input.partNumber),
      category: input.category,
      quantity: input.quantity,
      urgency: input.urgency,
      requiredBy: input.requiredBy,
      machineInfo: input.machineInfo,
      fulfilmentPreference: input.fulfilmentPreference,
      acceptableConditions: input.acceptableConditions,
      maxDistanceKm: input.maxDistanceKm ?? null,
      notes: input.notes,
      status: 'open',
    });
    if (normalizedSpecs.length) {
      await tx.insert(requestSpecs).values(
        normalizedSpecs.map((s) => ({
          id: newId(),
          requestId: id,
          key: s.key,
          label: s.label,
          valueText: s.valueText,
          valueNum: s.valueNum,
          unit: s.unit,
          canonicalValue: s.canonicalValue,
          canonicalUnit: s.canonicalUnit,
          tolerance: s.tolerance,
        })),
      );
    }
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'request.created',
      entityType: 'request',
      entityId: id,
      summary: `Requested ${input.quantity} × ${input.partName} (${input.urgency})`,
    });
  });

  await runRequestMatching(id);
  return getRequestForOrg(id, actor.org);
}

/**
 * Runs the matching engine for a request, records which listings matched, moves the request
 * to "matching" and notifies organizations holding exact or specification-level matches.
 */
export async function runRequestMatching(requestId: string): Promise<number> {
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, requestId) });
  if (!req) return 0;
  const [specs, buyer] = await Promise.all([
    db.select().from(requestSpecs).where(eq(requestSpecs.requestId, requestId)),
    db.query.organizations.findFirst({ where: eq(organizations.id, req.organizationId) }),
  ]);
  if (!buyer) return 0;
  const outcome = await findMatches(requestToQuery(req, specs, buyer));
  // Text-only similarity is never routed to suppliers as a "match".
  const routed = outcome.results.filter((r) => r.tier !== 'text');

  await db.transaction(async (tx) => {
    for (const r of routed) {
      await tx
        .insert(requestMatches)
        .values({
          id: newId(),
          requestId,
          organizationId: r.supplier.id,
          inventoryItemId: r.item.id,
          tier: r.tier,
          distanceKm: r.distanceKm,
        })
        .onConflictDoNothing();
    }
    const nextStatus: RequestStatus = req.status === 'open' && routed.length > 0 ? 'matching' : req.status;
    await tx
      .update(partRequests)
      .set({ matchCount: routed.length, status: nextStatus, updatedAt: new Date() })
      .where(eq(partRequests.id, requestId));
    if (nextStatus !== req.status) {
      await recordAudit(tx, {
        action: 'request.matching',
        entityType: 'request',
        entityId: requestId,
        summary: `${routed.length} matching listing${routed.length === 1 ? '' : 's'} found across ${new Set(routed.map((r) => r.supplier.id)).size} organization(s)`,
      });
    }
    const strongOrgs = routed.filter((r) => r.tier === 'exact' || r.tier === 'specification').map((r) => r.supplier.id);
    const altOrgs = routed.filter((r) => r.tier === 'alternative').map((r) => r.supplier.id);
    await notifyOrgs(tx, strongOrgs, {
      type: 'request.matched',
      title: `${req.urgency === 'critical' ? 'Critical request' : 'New request'} matches your inventory: ${req.partName}`,
      body: `${buyer.name} needs ${req.quantity} by ${req.requiredBy.toISOString().slice(0, 10)}. Reference ${req.reference}.`,
      link: `/app/requests/${requestId}`,
      email: req.urgency === 'critical' || req.urgency === 'high',
      sms: req.urgency === 'critical',
    });
    await notifyOrgs(
      tx,
      altOrgs.filter((o) => !strongOrgs.includes(o)),
      {
        type: 'request.matched',
        title: `Possible match for a request: ${req.partName}`,
        body: `Your listing may be an alternative. Review the requirements for ${req.reference}.`,
        link: `/app/requests/${requestId}`,
      },
    );
  });
  return routed.length;
}

/* ---------------------------------- Read ---------------------------------- */

export async function listRequests(org: Organization, q: z.output<typeof listRequestsSchema>) {
  await sweepExpired();
  const filters: (SQL | undefined)[] = [];
  if (q.scope === 'mine') {
    filters.push(eq(partRequests.organizationId, org.id));
  } else {
    filters.push(ne(partRequests.organizationId, org.id), inArray(partRequests.status, OPEN_STATUSES));
    if (q.matchedOnly === 'true') {
      filters.push(
        exists(
          db
            .select({ x: sql`1` })
            .from(requestMatches)
            .where(and(eq(requestMatches.requestId, partRequests.id), eq(requestMatches.organizationId, org.id))),
        ),
      );
    }
  }
  if (q.status) filters.push(eq(partRequests.status, q.status));
  if (q.active === 'true') filters.push(inArray(partRequests.status, ACTIVE_STATUSES));
  if (q.urgency) filters.push(eq(partRequests.urgency, q.urgency));
  if (q.q) {
    const p = `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`;
    filters.push(
      or(
        like(sql`lower(${partRequests.title})`, p),
        like(sql`lower(${partRequests.partName})`, p),
        like(sql`lower(coalesce(${partRequests.partNumber}, ''))`, p),
        like(sql`lower(${partRequests.reference})`, p),
      ),
    );
  }
  const where = and(...filters);
  const urgencyRank = sql`case ${partRequests.urgency} when 'critical' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;

  const [rows, totals] = await Promise.all([
    db
      .select({
        request: partRequests,
        buyerName: organizations.name,
        buyerVerification: organizations.verificationStatus,
        buyerLat: organizations.latitude,
        buyerLng: organizations.longitude,
        buyerCity: organizations.city,
        quotationCount: sql<number>`(select count(*) from ${quotations} where ${quotations.requestId} = ${partRequests.id} and ${quotations.status} in ('submitted','accepted'))`,
        myMatchCount: sql<number>`(select count(*) from ${requestMatches} where ${requestMatches.requestId} = ${partRequests.id} and ${requestMatches.organizationId} = ${org.id})`,
        myQuotationStatus: sql<string | null>`(select ${quotations.status} from ${quotations} where ${quotations.requestId} = ${partRequests.id} and ${quotations.supplierOrgId} = ${org.id} order by ${quotations.createdAt} desc limit 1)`,
      })
      .from(partRequests)
      .innerJoin(organizations, eq(organizations.id, partRequests.organizationId))
      .where(where)
      .orderBy(
        ...(q.scope === 'incoming' ? [urgencyRank, partRequests.requiredBy] : [desc(partRequests.createdAt)]),
      )
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db
      .select({ n: count() })
      .from(partRequests)
      .innerJoin(organizations, eq(organizations.id, partRequests.organizationId))
      .where(where),
  ]);

  return {
    items: rows.map((r) => ({
      ...serializeRequestCore(r.request),
      buyer: { name: r.buyerName, verificationStatus: r.buyerVerification, city: r.buyerCity },
      distanceKm:
        org.latitude != null && org.longitude != null && r.buyerLat != null && r.buyerLng != null
          ? Math.round(distanceKm({ lat: org.latitude, lng: org.longitude }, { lat: r.buyerLat, lng: r.buyerLng }) * 10) / 10
          : null,
      quotationCount: Number(r.quotationCount),
      myMatchCount: Number(r.myMatchCount),
      myQuotationStatus: r.myQuotationStatus,
    })),
    total: totals[0]?.n ?? 0,
  };
}

/** When an urgent request without quotations will next be escalated (null when it will not be). */
function nextEscalationAt(r: PartRequest): Date | null {
  if (r.urgency !== 'critical' && r.urgency !== 'high') return null;
  if (!OPEN_STATUSES.includes(r.status) || r.status === 'quoted') return null;
  const wait = ESCALATION_STEPS_MS[r.urgency][r.escalationLevel];
  return wait === undefined ? null : new Date(r.createdAt.getTime() + wait);
}

export function serializeRequestCore(r: PartRequest) {
  return {
    id: r.id,
    reference: r.reference,
    title: r.title,
    partName: r.partName,
    manufacturer: r.manufacturer,
    partNumber: r.partNumber,
    category: r.category,
    quantity: r.quantity,
    urgency: r.urgency,
    requiredBy: r.requiredBy,
    machineInfo: r.machineInfo,
    fulfilmentPreference: r.fulfilmentPreference,
    acceptableConditions: r.acceptableConditions,
    maxDistanceKm: r.maxDistanceKm,
    notes: r.notes,
    status: r.status,
    matchCount: r.matchCount,
    escalationLevel: r.escalationLevel,
    lastEscalatedAt: r.lastEscalatedAt,
    nextEscalationAt: nextEscalationAt(r),
    acceptedQuotationId: r.acceptedQuotationId,
    closedAt: r.closedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/**
 * Request detail with organization-aware visibility:
 *  - owner: everything, including all quotations, matches and procurement
 *  - other business: only while open, or if they quoted; sees only their own quotation
 */
export async function getRequestForOrg(requestId: string, org: Organization) {
  await sweepExpired();
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, requestId) });
  if (!req) throw notFound('Request');
  const isOwner = req.organizationId === org.id;
  const isAdmin = org.type === 'platform';

  const myQuotes = isOwner
    ? []
    : await db
        .select()
        .from(quotations)
        .where(and(eq(quotations.requestId, requestId), eq(quotations.supplierOrgId, org.id)))
        .orderBy(desc(quotations.createdAt));
  if (!isOwner && !isAdmin && !OPEN_STATUSES.includes(req.status) && myQuotes.length === 0) {
    throw notFound('Request');
  }

  const [specs, buyer] = await Promise.all([
    db.select().from(requestSpecs).where(eq(requestSpecs.requestId, requestId)),
    db.query.organizations.findFirst({ where: eq(organizations.id, req.organizationId) }),
  ]);

  const quoteRows = await db
    .select({ q: quotations, supplierName: organizations.name, supplierVerification: organizations.verificationStatus, supplierLat: organizations.latitude, supplierLng: organizations.longitude, supplierCity: organizations.city, supplierType: organizations.type })
    .from(quotations)
    .innerJoin(organizations, eq(organizations.id, quotations.supplierOrgId))
    .where(
      isOwner || isAdmin
        ? eq(quotations.requestId, requestId)
        : and(eq(quotations.requestId, requestId), eq(quotations.supplierOrgId, org.id)),
    )
    .orderBy(quotations.unitPriceMinor);

  const buyerLoc = buyer?.latitude != null && buyer.longitude != null ? { lat: buyer.latitude, lng: buyer.longitude } : null;
  const quotes = quoteRows.map((r) => ({
    ...serializeQuotation(r.q),
    supplier: {
      id: r.q.supplierOrgId,
      name: r.supplierName,
      type: r.supplierType,
      verificationStatus: r.supplierVerification,
      city: r.supplierCity,
      distanceKm:
        buyerLoc && r.supplierLat != null && r.supplierLng != null
          ? Math.round(distanceKm(buyerLoc, { lat: r.supplierLat, lng: r.supplierLng }) * 10) / 10
          : null,
    },
  }));

  const myMatches = !isOwner
    ? await db
        .select({
          itemId: inventoryItems.id,
          name: inventoryItems.name,
          partNumber: inventoryItems.partNumber,
          manufacturer: inventoryItems.manufacturer,
          condition: inventoryItems.condition,
          quantityFree: sql<number>`${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}`,
          priceMinor: inventoryItems.priceMinor,
          currency: inventoryItems.currency,
          lastVerifiedAt: inventoryItems.lastVerifiedAt,
          tier: requestMatches.tier,
        })
        .from(requestMatches)
        .innerJoin(inventoryItems, eq(inventoryItems.id, requestMatches.inventoryItemId))
        .where(and(eq(requestMatches.requestId, requestId), eq(requestMatches.organizationId, org.id), isNull(inventoryItems.archivedAt)))
    : [];

  const procurement = await db.query.procurements.findFirst({ where: eq(procurements.requestId, requestId) });
  const canSeeProcurement = procurement && (isOwner || isAdmin || procurement.supplierOrgId === org.id);

  const historyEntities = [{ type: 'request', id: requestId }, ...quotes.map((q) => ({ type: 'quotation', id: q.id }))];
  if (canSeeProcurement) historyEntities.push({ type: 'procurement', id: procurement.id });
  // Non-owners only receive their own quotations above, so the history is already scoped to them.
  const history = await entityHistory(historyEntities);

  return {
    ...serializeRequestCore(req),
    specs: specs.map((s) => ({ key: s.key, label: s.label, value: s.valueText, unit: s.unit, tolerance: s.tolerance })),
    buyer: buyer
      ? {
          id: buyer.id,
          name: buyer.name,
          verificationStatus: buyer.verificationStatus,
          city: buyer.city,
          country: buyer.country,
          latitude: buyer.latitude,
          longitude: buyer.longitude,
        }
      : null,
    distanceKm:
      !isOwner && buyerLoc && org.latitude != null && org.longitude != null
        ? Math.round(distanceKm(buyerLoc, { lat: org.latitude, lng: org.longitude }) * 10) / 10
        : null,
    viewer: {
      isOwner,
      canQuote: !isOwner && !isAdmin && OPEN_STATUSES.includes(req.status) && !myQuotes.some((q) => q.status === 'submitted'),
      canCancel: isOwner && [...OPEN_STATUSES, 'accepted'].includes(req.status),
    },
    quotations: quotes,
    myMatches,
    procurement: canSeeProcurement ? { id: procurement.id, reference: procurement.reference, status: procurement.status } : null,
    history,
  };
}

/** Live re-run of matching for the owner (results reflect current inventory). */
export async function liveMatchesForOwner(requestId: string, org: Organization) {
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, requestId) });
  if (!req || req.organizationId !== org.id) throw notFound('Request');
  const specs = await db.select().from(requestSpecs).where(eq(requestSpecs.requestId, requestId));
  return findMatches(requestToQuery(req, specs, org));
}

export function serializeQuotation(q: typeof quotations.$inferSelect) {
  return {
    id: q.id,
    requestId: q.requestId,
    supplierOrgId: q.supplierOrgId,
    inventoryItemId: q.inventoryItemId,
    partDescription: q.partDescription,
    manufacturer: q.manufacturer,
    partNumber: q.partNumber,
    condition: q.condition,
    quantity: q.quantity,
    unitPriceMinor: q.unitPriceMinor,
    totalMinor: q.unitPriceMinor * q.quantity,
    currency: q.currency,
    availabilityConfirmedAt: q.availabilityConfirmedAt,
    fulfilmentMethod: q.fulfilmentMethod,
    leadTimeNote: q.leadTimeNote,
    terms: q.terms,
    validUntil: q.validUntil,
    status: q.status,
    respondedAt: q.respondedAt,
    createdAt: q.createdAt,
  };
}

/* --------------------------------- Cancel --------------------------------- */

export async function cancelRequest(requestId: string, actor: Actor, reason: string | null) {
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, requestId) });
  if (!req) throw notFound('Request');
  if (req.organizationId !== actor.org.id) throw forbidden();
  if (![...OPEN_STATUSES, 'accepted'].includes(req.status)) {
    throw conflict(`A request in status "${req.status}" cannot be cancelled.`);
  }

  const affectedSuppliers: string[] = [];
  await db.transaction(async (tx) => {
    const res = await tx
      .update(partRequests)
      .set({ status: 'cancelled', closedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(partRequests.id, requestId), eq(partRequests.status, req.status)));
    if (res.rowsAffected !== 1) throw conflict('The request changed while you were cancelling it. Reload and try again.');

    const open = await tx
      .update(quotations)
      .set({ status: 'rejected', respondedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(quotations.requestId, requestId), eq(quotations.status, 'submitted')))
      .returning({ supplierOrgId: quotations.supplierOrgId });
    affectedSuppliers.push(...open.map((o) => o.supplierOrgId));

    const proc = await tx.query.procurements.findFirst({ where: eq(procurements.requestId, requestId) });
    if (proc && proc.status === 'confirmed') {
      await tx.update(procurements).set({ status: 'cancelled', updatedAt: new Date() }).where(eq(procurements.id, proc.id));
      if (proc.inventoryItemId) await releaseStock(tx, proc.inventoryItemId, proc.quantity);
      affectedSuppliers.push(proc.supplierOrgId);
      await recordAudit(tx, {
        actorUserId: actor.userId,
        actorOrgId: actor.org.id,
        action: 'procurement.cancelled',
        entityType: 'procurement',
        entityId: proc.id,
        summary: 'Cancelled by buyer before fulfilment; reserved stock released',
      });
    }
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'request.cancelled',
      entityType: 'request',
      entityId: requestId,
      summary: reason ? `Cancelled: ${reason}` : 'Cancelled by buyer',
    });
    await notifyOrgs(tx, affectedSuppliers, {
      type: 'request.status',
      title: `${req.reference} was cancelled by the buyer`,
      body: reason ?? undefined,
      link: `/app/requests/${requestId}`,
    });
  });
  return getRequestForOrg(requestId, actor.org);
}

