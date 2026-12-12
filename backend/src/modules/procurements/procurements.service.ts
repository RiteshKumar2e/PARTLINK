import { and, count, desc, eq, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { db } from '../../db/client.js';
import {
  organizations,
  partRequests,
  procurements,
  quotations,
  type Organization,
  type ProcurementStatus,
  type RequestStatus,
} from '../../db/schema.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { entityHistory, recordAudit } from '../audit/audit.service.js';
import { notifyOrgs } from '../notifications/notifications.service.js';
import { consumeStock, releaseStock } from '../inventory/inventory.service.js';
import { serializeQuotation } from '../requests/requests.service.js';

interface Actor {
  userId: string;
  org: Organization;
}

type Party = 'buyer' | 'supplier';

/** Allowed transitions and which party may perform them. */
const TRANSITIONS: Record<ProcurementStatus, Partial<Record<ProcurementStatus, Party[]>>> = {
  confirmed: { in_fulfilment: ['supplier'], cancelled: ['buyer', 'supplier'] },
  in_fulfilment: { delivered: ['supplier'], completed: ['buyer'] },
  delivered: { completed: ['buyer'] },
  completed: {},
  cancelled: {},
};

const REQUEST_STATUS_FOR: Record<ProcurementStatus, RequestStatus> = {
  confirmed: 'accepted',
  in_fulfilment: 'fulfilment',
  delivered: 'fulfilment',
  completed: 'completed',
  cancelled: 'cancelled',
};

const LABEL: Record<ProcurementStatus, string> = {
  confirmed: 'Confirmed',
  in_fulfilment: 'Dispatched / ready for pickup',
  delivered: 'Delivered',
  completed: 'Completed — receipt confirmed',
  cancelled: 'Cancelled',
};

export function allowedTransitions(status: ProcurementStatus, party: Party): ProcurementStatus[] {
  return (Object.entries(TRANSITIONS[status]) as [ProcurementStatus, Party[]][])
    .filter(([, parties]) => parties.includes(party))
    .map(([s]) => s);
}

export async function updateProcurementStatus(id: string, next: ProcurementStatus, actor: Actor, note: string | null) {
  const proc = await db.query.procurements.findFirst({ where: eq(procurements.id, id) });
  if (!proc) throw notFound('Transaction');
  const party: Party | null =
    proc.buyerOrgId === actor.org.id ? 'buyer' : proc.supplierOrgId === actor.org.id ? 'supplier' : null;
  if (!party) throw notFound('Transaction');
  const parties = TRANSITIONS[proc.status][next];
  if (!parties) throw conflict(`Cannot move from "${proc.status}" to "${next}".`);
  if (!parties.includes(party)) throw forbidden(`Only the ${parties.join(' or ')} can mark this ${LABEL[next].toLowerCase()}.`);

  await db.transaction(async (tx) => {
    const res = await tx
      .update(procurements)
      .set({ status: next, updatedAt: new Date(), ...(next === 'completed' && { completedAt: new Date() }) })
      .where(and(eq(procurements.id, id), eq(procurements.status, proc.status)));
    if (res.rowsAffected !== 1) throw conflict('The transaction changed in the meantime. Reload and try again.');

    if (proc.inventoryItemId) {
      if (next === 'completed') await consumeStock(tx, proc.inventoryItemId, proc.quantity);
      if (next === 'cancelled') await releaseStock(tx, proc.inventoryItemId, proc.quantity);
    }
    await tx
      .update(partRequests)
      .set({
        status: REQUEST_STATUS_FOR[next],
        updatedAt: new Date(),
        ...((next === 'completed' || next === 'cancelled') && { closedAt: new Date() }),
      })
      .where(eq(partRequests.id, proc.requestId));

    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: `procurement.${next}`,
      entityType: 'procurement',
      entityId: id,
      summary: `${LABEL[next]}${note ? ` — ${note}` : ''}`,
    });
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.org.id,
      action: `request.${REQUEST_STATUS_FOR[next]}`,
      entityType: 'request',
      entityId: proc.requestId,
      summary: `Transaction ${proc.reference}: ${LABEL[next].toLowerCase()}`,
    });
    const other = party === 'buyer' ? proc.supplierOrgId : proc.buyerOrgId;
    await notifyOrgs(tx, [other], {
      type: 'procurement.status',
      title: `${proc.reference}: ${LABEL[next]}`,
      body: note ?? `${actor.org.name} updated the transaction.`,
      link: `/app/transactions/${id}`,
      email: next === 'cancelled' || next === 'in_fulfilment',
    });
  });
  return getProcurement(id, actor.org);
}

const buyer = alias(organizations, 'buyer');
const supplier = alias(organizations, 'supplier');

export async function listProcurements(
  org: Organization,
  q: { role: 'all' | 'buyer' | 'supplier'; status?: ProcurementStatus; page: number; pageSize: number },
) {
  const isAdmin = org.type === 'platform';
  const roleFilter: SQL | undefined = isAdmin
    ? undefined
    : q.role === 'buyer'
      ? eq(procurements.buyerOrgId, org.id)
      : q.role === 'supplier'
        ? eq(procurements.supplierOrgId, org.id)
        : or(eq(procurements.buyerOrgId, org.id), eq(procurements.supplierOrgId, org.id));
  const where = and(roleFilter, q.status ? eq(procurements.status, q.status) : undefined);
  const [rows, totals] = await Promise.all([
    db
      .select({
        p: procurements,
        buyerName: buyer.name,
        supplierName: supplier.name,
        requestReference: partRequests.reference,
        partName: partRequests.partName,
        urgency: partRequests.urgency,
      })
      .from(procurements)
      .innerJoin(buyer, eq(buyer.id, procurements.buyerOrgId))
      .innerJoin(supplier, eq(supplier.id, procurements.supplierOrgId))
      .innerJoin(partRequests, eq(partRequests.id, procurements.requestId))
      .where(where)
      .orderBy(desc(procurements.updatedAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(procurements).where(where),
  ]);
  return {
    items: rows.map((r) => ({
      ...r.p,
      buyerName: r.buyerName,
      supplierName: r.supplierName,
      requestReference: r.requestReference,
      partName: r.partName,
      urgency: r.urgency,
      myRole: r.p.buyerOrgId === org.id ? 'buyer' : r.p.supplierOrgId === org.id ? 'supplier' : 'observer',
    })),
    total: totals[0]?.n ?? 0,
  };
}

export async function getProcurement(id: string, org: Organization) {
  const rows = await db
    .select({ p: procurements, buyer, supplier, request: partRequests, quotation: quotations })
    .from(procurements)
    .innerJoin(buyer, eq(buyer.id, procurements.buyerOrgId))
    .innerJoin(supplier, eq(supplier.id, procurements.supplierOrgId))
    .innerJoin(partRequests, eq(partRequests.id, procurements.requestId))
    .innerJoin(quotations, eq(quotations.id, procurements.quotationId))
    .where(eq(procurements.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw notFound('Transaction');
  const party: Party | null =
    row.p.buyerOrgId === org.id ? 'buyer' : row.p.supplierOrgId === org.id ? 'supplier' : null;
  if (!party && org.type !== 'platform') throw notFound('Transaction');

  const contact = (o: typeof row.buyer) => ({
    id: o.id,
    name: o.name,
    type: o.type,
    verificationStatus: o.verificationStatus,
    city: o.city,
    country: o.country,
    addressLine: o.addressLine,
    phone: o.phone,
    contactEmail: o.contactEmail,
  });

  return {
    ...row.p,
    // The list fields too: the detail shares the list item's shape (title, urgency mark).
    buyerName: row.buyer.name,
    supplierName: row.supplier.name,
    requestReference: row.request.reference,
    partName: row.request.partName,
    urgency: row.request.urgency,
    myRole: party ?? 'observer',
    allowedTransitions: party ? allowedTransitions(row.p.status, party) : [],
    buyer: contact(row.buyer),
    supplier: contact(row.supplier),
    request: {
      id: row.request.id,
      reference: row.request.reference,
      title: row.request.title,
      partName: row.request.partName,
      quantity: row.request.quantity,
      urgency: row.request.urgency,
      requiredBy: row.request.requiredBy,
      status: row.request.status,
      machineInfo: row.request.machineInfo,
    },
    quotation: serializeQuotation(row.quotation),
    history: await entityHistory([
      { type: 'request', id: row.request.id },
      { type: 'quotation', id: row.quotation.id },
      { type: 'procurement', id: row.p.id },
    ]),
  };
}
