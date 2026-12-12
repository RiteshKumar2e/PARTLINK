import { and, count, desc, eq, gt, inArray, ne } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  inventoryItems,
  organizations,
  partRequests,
  procurements,
  quotations,
  type Organization,
} from '../../db/schema.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { newId, shortRef } from '../../lib/ids.js';
import { recordAudit } from '../audit/audit.service.js';
import { notifyOrgs } from '../notifications/notifications.service.js';
import { reserveStock } from '../inventory/inventory.service.js';
import { OPEN_STATUSES, serializeQuotation, sweepExpired } from '../requests/requests.service.js';
import type { z } from 'zod';
import type { listQuotationsSchema, submitQuotationSchema } from './quotations.schemas.js';

interface Actor {
  userId: string;
  org: Organization;
}

const money = (minor: number, currency: string) => `${currency} ${(minor / 100).toFixed(2)}`;

export async function submitQuotation(requestId: string, input: z.output<typeof submitQuotationSchema>, actor: Actor) {
  await sweepExpired(true);
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, requestId) });
  if (!req) throw notFound('Request');
  if (req.organizationId === actor.org.id) throw forbidden('You cannot quote on your own request.');
  if (!OPEN_STATUSES.includes(req.status)) throw conflict('This request is no longer accepting quotations.');
  if (!req.acceptableConditions.includes(input.condition)) {
    throw badRequest(`The buyer only accepts: ${req.acceptableConditions.join(', ')}.`);
  }
  if (input.quantity > req.quantity) throw badRequest(`The request is for ${req.quantity}; you cannot quote more.`);
  if (input.validUntil.getTime() < Date.now() + 3_600_000) throw badRequest('Quotations must be valid for at least one hour.');

  if (input.inventoryItemId) {
    const item = await db.query.inventoryItems.findFirst({
      where: and(eq(inventoryItems.id, input.inventoryItemId), eq(inventoryItems.organizationId, actor.org.id)),
    });
    if (!item || item.archivedAt) throw badRequest('The linked inventory item was not found in your inventory.');
    const free = item.quantityAvailable - item.quantityReserved;
    if (free < input.quantity) throw conflict(`Only ${free} ${item.unit} of the linked item are free.`);
    if (item.condition !== input.condition) throw badRequest('Quoted condition must match the linked inventory item.');
  }

  const id = newId();
  await db.transaction(async (tx) => {
    try {
      await tx.insert(quotations).values({
        id,
        requestId,
        supplierOrgId: actor.org.id,
        inventoryItemId: input.inventoryItemId ?? null,
        submittedBy: actor.userId,
        partDescription: input.partDescription,
        manufacturer: input.manufacturer,
        partNumber: input.partNumber,
        condition: input.condition,
        quantity: input.quantity,
        unitPriceMinor: Math.round(input.unitPrice * 100),
        currency: input.currency,
        availabilityConfirmedAt: new Date(),
        fulfilmentMethod: input.fulfilmentMethod,
        leadTimeNote: input.leadTimeNote,
        terms: input.terms,
        validUntil: input.validUntil,
      });
    } catch (err) {
      if (String((err as { cause?: unknown }).cause ?? err).includes('UNIQUE')) {
        throw conflict('You already have an active quotation on this request. Withdraw it to submit a new one.');
      }
      throw err;
    }
    // Confirming availability for a quote is a physical stock check: refresh verification.
    if (input.inventoryItemId) {
      await tx
        .update(inventoryItems)
        .set({ lastVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(inventoryItems.id, input.inventoryItemId));
      const it = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, input.inventoryItemId) });
      if (it?.status === 'pending_verification') {
        await tx.update(inventoryItems).set({ status: 'available' }).where(eq(inventoryItems.id, it.id));
      }
    }
    const moved = await tx
      .update(partRequests)
      .set({ status: 'quoted', updatedAt: new Date() })
      .where(and(eq(partRequests.id, requestId), inArray(partRequests.status, ['open', 'matching'])));
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'quotation.submitted',
      entityType: 'quotation',
      entityId: id,
      summary: `${actor.org.name} quoted ${input.quantity} × ${money(Math.round(input.unitPrice * 100), input.currency)} (availability confirmed)`,
    });
    if (moved.rowsAffected) {
      await recordAudit(tx, { action: 'request.quoted', entityType: 'request', entityId: requestId, summary: 'First quotation received' });
    }
    await notifyOrgs(tx, [req.organizationId], {
      type: 'quotation.received',
      title: `New quotation for ${req.reference}`,
      body: `${actor.org.name} offered ${input.quantity} × ${req.partName} at ${money(Math.round(input.unitPrice * 100), input.currency)} each.`,
      link: `/app/requests/${requestId}`,
      email: true,
    });
  });
  const q = await db.query.quotations.findFirst({ where: eq(quotations.id, id) });
  return serializeQuotation(q!);
}

export async function withdrawQuotation(quotationId: string, actor: Actor) {
  const q = await db.query.quotations.findFirst({ where: eq(quotations.id, quotationId) });
  if (!q || q.supplierOrgId !== actor.org.id) throw notFound('Quotation');
  const res = await db
    .update(quotations)
    .set({ status: 'withdrawn', updatedAt: new Date() })
    .where(and(eq(quotations.id, quotationId), eq(quotations.status, 'submitted')));
  if (res.rowsAffected !== 1) throw conflict('Only submitted quotations can be withdrawn.');
  await recordAudit(db, {
    actorUserId: actor.userId,
    actorOrgId: actor.org.id,
    action: 'quotation.withdrawn',
    entityType: 'quotation',
    entityId: quotationId,
    summary: `${actor.org.name} withdrew its quotation`,
  });
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, q.requestId) });
  if (req) {
    await notifyOrgs(db, [req.organizationId], {
      type: 'quotation.rejected',
      title: `A quotation for ${req.reference} was withdrawn`,
      link: `/app/requests/${req.id}`,
    });
  }
}

async function loadForBuyer(quotationId: string, actor: Actor) {
  const q = await db.query.quotations.findFirst({ where: eq(quotations.id, quotationId) });
  if (!q) throw notFound('Quotation');
  const req = await db.query.partRequests.findFirst({ where: eq(partRequests.id, q.requestId) });
  if (!req || req.organizationId !== actor.org.id) throw notFound('Quotation');
  return { q, req };
}

export async function rejectQuotation(quotationId: string, actor: Actor, note: string | null) {
  const { q, req } = await loadForBuyer(quotationId, actor);
  const res = await db
    .update(quotations)
    .set({ status: 'rejected', respondedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(quotations.id, quotationId), eq(quotations.status, 'submitted')));
  if (res.rowsAffected !== 1) throw conflict('Only submitted quotations can be rejected.');
  await recordAudit(db, {
    actorUserId: actor.userId,
    actorOrgId: actor.org.id,
    action: 'quotation.rejected',
    entityType: 'quotation',
    entityId: quotationId,
    summary: note ? `Declined by buyer: ${note}` : 'Declined by buyer',
  });
  await notifyOrgs(db, [q.supplierOrgId], {
    type: 'quotation.rejected',
    title: `Your quotation for ${req.reference} was declined`,
    body: note ?? undefined,
    link: `/app/requests/${req.id}`,
  });
}

/**
 * Accepting is a single transaction with three guards against conflicting acceptance:
 *  1. the request row moves to "accepted" only if it is still open and has no accepted quote;
 *  2. the quotation moves to "accepted" only if it is still submitted and valid;
 *  3. stock is reserved with a conditional update (no overselling);
 * plus unique indexes on procurements(request_id) and procurements(quotation_id).
 * Any failed guard rolls the whole transaction back.
 */
export async function acceptQuotation(quotationId: string, actor: Actor) {
  await sweepExpired(true);
  const { q, req } = await loadForBuyer(quotationId, actor);
  const procurementId = newId();
  const reference = shortRef('PO');
  let rejectedSuppliers: string[] = [];

  await db.transaction(async (tx) => {
    const r1 = await tx
      .update(partRequests)
      .set({ status: 'accepted', acceptedQuotationId: q.id, updatedAt: new Date() })
      .where(and(eq(partRequests.id, req.id), inArray(partRequests.status, OPEN_STATUSES)));
    if (r1.rowsAffected !== 1) throw conflict('This request already has an accepted quotation or is closed.');

    const r2 = await tx
      .update(quotations)
      .set({ status: 'accepted', respondedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(quotations.id, q.id), eq(quotations.status, 'submitted'), gt(quotations.validUntil, new Date())));
    if (r2.rowsAffected !== 1) throw conflict('This quotation is no longer available (withdrawn, expired or already answered).');

    if (q.inventoryItemId) {
      const reserved = await reserveStock(tx, q.inventoryItemId, q.quantity);
      if (!reserved) throw conflict('The supplier no longer has enough free stock for this quotation.');
    }

    await tx.insert(procurements).values({
      id: procurementId,
      reference,
      requestId: req.id,
      quotationId: q.id,
      buyerOrgId: req.organizationId,
      supplierOrgId: q.supplierOrgId,
      inventoryItemId: q.inventoryItemId,
      quantity: q.quantity,
      unitPriceMinor: q.unitPriceMinor,
      totalMinor: q.unitPriceMinor * q.quantity,
      currency: q.currency,
      fulfilmentMethod: q.fulfilmentMethod,
      status: 'confirmed',
    });

    const others = await tx
      .update(quotations)
      .set({ status: 'rejected', respondedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(quotations.requestId, req.id), eq(quotations.status, 'submitted'), ne(quotations.id, q.id)))
      .returning({ id: quotations.id, supplierOrgId: quotations.supplierOrgId });
    rejectedSuppliers = others.map((o) => o.supplierOrgId);

    const supplier = await tx.query.organizations.findFirst({ where: eq(organizations.id, q.supplierOrgId) });
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'quotation.accepted',
      entityType: 'quotation',
      entityId: q.id,
      summary: `Accepted quotation from ${supplier?.name ?? 'supplier'}`,
    });
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'request.accepted',
      entityType: 'request',
      entityId: req.id,
      summary: `Procurement ${reference} created`,
    });
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: 'procurement.confirmed',
      entityType: 'procurement',
      entityId: procurementId,
      summary: `${q.quantity} × ${q.partDescription} for ${money(q.unitPriceMinor * q.quantity, q.currency)}${q.inventoryItemId ? '; stock reserved' : ''}`,
    });
    for (const o of others) {
      await recordAudit(tx, {
        action: 'quotation.rejected',
        entityType: 'quotation',
        entityId: o.id,
        summary: 'Closed: buyer accepted another quotation',
      });
    }
    await notifyOrgs(tx, [q.supplierOrgId], {
      type: 'quotation.accepted',
      title: `Quotation accepted — ${reference}`,
      body: `${actor.org.name} accepted your offer for ${req.reference}. Prepare the order for ${q.fulfilmentMethod}.`,
      link: `/app/transactions/${procurementId}`,
      email: true,
    });
    if (q.inventoryItemId) {
      await notifyOrgs(tx, [q.supplierOrgId], {
        type: 'stock.reserved',
        title: `${q.quantity} units reserved for ${reference}`,
        link: `/app/inventory/${q.inventoryItemId}`,
      });
    }
    await notifyOrgs(tx, rejectedSuppliers, {
      type: 'quotation.rejected',
      title: `${req.reference} was awarded to another supplier`,
      link: `/app/requests/${req.id}`,
    });
  });
  return { procurementId, reference };
}

export async function listQuotations(org: Organization, q: z.output<typeof listQuotationsSchema>) {
  await sweepExpired();
  const scopeFilter =
    q.scope === 'submitted' ? eq(quotations.supplierOrgId, org.id) : eq(partRequests.organizationId, org.id);
  const where = and(scopeFilter, q.status ? eq(quotations.status, q.status) : undefined);
  const counterparty = q.scope === 'submitted' ? partRequests.organizationId : quotations.supplierOrgId;
  const [rows, totals] = await Promise.all([
    db
      .select({
        q: quotations,
        request: {
          id: partRequests.id,
          reference: partRequests.reference,
          title: partRequests.title,
          partName: partRequests.partName,
          quantity: partRequests.quantity,
          urgency: partRequests.urgency,
          requiredBy: partRequests.requiredBy,
          status: partRequests.status,
        },
        counterpartyName: organizations.name,
        counterpartyVerification: organizations.verificationStatus,
      })
      .from(quotations)
      .innerJoin(partRequests, eq(partRequests.id, quotations.requestId))
      .innerJoin(organizations, eq(organizations.id, counterparty))
      .where(where)
      .orderBy(desc(quotations.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db
      .select({ n: count() })
      .from(quotations)
      .innerJoin(partRequests, eq(partRequests.id, quotations.requestId))
      .where(where),
  ]);
  return {
    items: rows.map((r) => ({
      ...serializeQuotation(r.q),
      request: r.request,
      counterparty: { name: r.counterpartyName, verificationStatus: r.counterpartyVerification },
    })),
    total: totals[0]?.n ?? 0,
  };
}
