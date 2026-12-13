import { and, asc, count, desc, eq, inArray, isNull, like, lt, or, sql, type SQL } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import {
  inventoryImages,
  inventoryItems,
  inventorySpecs,
  organizations,
  type InventoryItem,
  type StockStatus,
} from '../../db/schema.js';
import { env } from '../../config/env.js';
import { conflict, notFound } from '../../lib/errors.js';
import { newId, newPartCode } from '../../lib/ids.js';
import { daysAgo } from '../../lib/time.js';
import { normalizeManufacturer, normalizePartNumber } from '../matching/normalize.js';
import { normalizeSpec, type SpecInput } from '../matching/specs.js';
import { recordAudit } from '../audit/audit.service.js';
import { stockConfidence } from './stock.js';
import type { ItemInput, ItemUpdate } from './inventory.schemas.js';
import type { z } from 'zod';
import type { listQuerySchema } from './inventory.schemas.js';

export interface Actor {
  userId: string;
  orgId: string;
}

/** Status is derived from quantities and verification so it can never drift from the data. */
export function deriveStatus(
  item: Pick<InventoryItem, 'quantityAvailable' | 'quantityReserved' | 'lastVerifiedAt'>,
  markUnavailable = false,
): StockStatus {
  if (markUnavailable) return 'unavailable';
  const free = item.quantityAvailable - item.quantityReserved;
  if (item.quantityAvailable <= 0) return 'unavailable';
  if (free <= 0) return 'reserved';
  if (!item.lastVerifiedAt) return 'pending_verification';
  return 'available';
}

export const toMinor = (price: number | null | undefined) => (price == null ? null : Math.round(price * 100));

export async function replaceSpecs(conn: DbOrTx, itemId: string, specs: SpecInput[]): Promise<void> {
  await conn.delete(inventorySpecs).where(eq(inventorySpecs.itemId, itemId));
  if (!specs.length) return;
  const seen = new Set<string>();
  const rows = [];
  for (const s of specs) {
    const n = normalizeSpec(s);
    if (seen.has(n.key)) continue; // one value per property
    seen.add(n.key);
    rows.push({
      id: newId(),
      itemId,
      key: n.key,
      label: n.label,
      valueText: n.valueText,
      valueNum: n.valueNum,
      unit: n.unit,
      canonicalValue: n.canonicalValue,
      canonicalUnit: n.canonicalUnit,
    });
  }
  await conn.insert(inventorySpecs).values(rows);
}

export function buildItemValues(input: ItemInput, actor: Actor) {
  const lastVerifiedAt = input.confirmStock ? new Date() : null;
  const base = { quantityAvailable: input.quantityAvailable, quantityReserved: 0, lastVerifiedAt };
  return {
    id: newId(),
    code: newPartCode(),
    organizationId: actor.orgId,
    name: input.name,
    manufacturer: input.manufacturer,
    manufacturerNormalized: normalizeManufacturer(input.manufacturer),
    partNumber: input.partNumber,
    partNumberNormalized: normalizePartNumber(input.partNumber),
    modelNumber: input.modelNumber,
    sku: input.sku,
    category: input.category,
    description: input.description,
    condition: input.condition,
    conditionNotes: input.conditionNotes,
    quantityAvailable: input.quantityAvailable,
    minOrderQuantity: input.minOrderQuantity,
    unit: input.unit,
    priceMinor: toMinor(input.price),
    currency: input.currency,
    visibility: input.visibility,
    storageLocation: input.storageLocation,
    lastVerifiedAt,
    status: deriveStatus(base, input.markUnavailable),
    createdBy: actor.userId,
  };
}

export async function createItem(input: ItemInput, actor: Actor) {
  const values = buildItemValues(input, actor);
  await db.transaction(async (tx) => {
    await tx.insert(inventoryItems).values(values);
    await replaceSpecs(tx, values.id, input.specs);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.orgId,
      action: 'inventory.created',
      entityType: 'inventory_item',
      entityId: values.id,
      summary: `Listed ${input.quantityAvailable} × ${input.name}`,
    });
  });
  return getOwnItem(values.id, actor.orgId);
}

async function loadOwned(itemId: string, orgId: string): Promise<InventoryItem> {
  const item = await db.query.inventoryItems.findFirst({
    where: and(eq(inventoryItems.id, itemId), eq(inventoryItems.organizationId, orgId), isNull(inventoryItems.archivedAt)),
  });
  if (!item) throw notFound('Inventory item');
  return item;
}

export async function updateItem(itemId: string, input: ItemUpdate, actor: Actor) {
  const current = await loadOwned(itemId, actor.orgId);
  const quantityAvailable = input.quantityAvailable ?? current.quantityAvailable;
  if (quantityAvailable < current.quantityReserved) {
    throw conflict(`${current.quantityReserved} units are reserved for accepted orders; quantity cannot go below that.`);
  }
  // Stating a new count, or explicitly confirming, counts as a stock verification.
  const verified = input.confirmStock || (input.quantityAvailable !== undefined && input.quantityAvailable !== current.quantityAvailable);
  const lastVerifiedAt = verified ? new Date() : current.lastVerifiedAt;
  const markUnavailable = input.markUnavailable ?? (current.status === 'unavailable' && current.quantityAvailable > 0);

  const patch: Partial<typeof inventoryItems.$inferInsert> = {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.manufacturer !== undefined && {
      manufacturer: input.manufacturer,
      manufacturerNormalized: normalizeManufacturer(input.manufacturer),
    }),
    ...(input.partNumber !== undefined && {
      partNumber: input.partNumber,
      partNumberNormalized: normalizePartNumber(input.partNumber),
    }),
    ...(input.modelNumber !== undefined && { modelNumber: input.modelNumber }),
    ...(input.sku !== undefined && { sku: input.sku }),
    ...(input.category !== undefined && { category: input.category }),
    ...(input.description !== undefined && { description: input.description }),
    ...(input.condition !== undefined && { condition: input.condition }),
    ...(input.conditionNotes !== undefined && { conditionNotes: input.conditionNotes }),
    ...(input.minOrderQuantity !== undefined && { minOrderQuantity: input.minOrderQuantity }),
    ...(input.unit !== undefined && { unit: input.unit }),
    ...(input.price !== undefined && { priceMinor: toMinor(input.price) }),
    ...(input.currency !== undefined && { currency: input.currency }),
    ...(input.visibility !== undefined && { visibility: input.visibility }),
    ...(input.storageLocation !== undefined && { storageLocation: input.storageLocation }),
    quantityAvailable,
    lastVerifiedAt,
    status: deriveStatus({ quantityAvailable, quantityReserved: current.quantityReserved, lastVerifiedAt }, markUnavailable),
    updatedAt: new Date(),
  };

  await db.transaction(async (tx) => {
    await tx.update(inventoryItems).set(patch).where(eq(inventoryItems.id, itemId));
    if (input.specs) await replaceSpecs(tx, itemId, input.specs);
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.orgId,
      action: verified ? 'inventory.stock_verified' : 'inventory.updated',
      entityType: 'inventory_item',
      entityId: itemId,
      summary:
        input.quantityAvailable !== undefined && input.quantityAvailable !== current.quantityAvailable
          ? `Quantity ${current.quantityAvailable} → ${quantityAvailable}`
          : verified
            ? 'Stock count confirmed'
            : 'Listing details updated',
    });
  });
  return getOwnItem(itemId, actor.orgId);
}

export async function archiveItem(itemId: string, actor: Actor): Promise<void> {
  const item = await loadOwned(itemId, actor.orgId);
  if (item.quantityReserved > 0) {
    throw conflict('This item has stock reserved for an active order and cannot be removed.');
  }
  await db.transaction(async (tx) => {
    await tx
      .update(inventoryItems)
      .set({ archivedAt: new Date(), status: 'unavailable', updatedAt: new Date() })
      .where(eq(inventoryItems.id, itemId));
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.orgId,
      action: 'inventory.archived',
      entityType: 'inventory_item',
      entityId: itemId,
      summary: `Removed listing ${item.name}`,
    });
  });
}

async function specsAndImages(ids: string[]) {
  if (!ids.length) return { specs: new Map(), images: new Map() } as const;
  const [specs, images] = await Promise.all([
    db.select().from(inventorySpecs).where(inArray(inventorySpecs.itemId, ids)),
    // Image bytes are not needed for listing: select only the metadata.
    db
      .select({ id: inventoryImages.id, itemId: inventoryImages.itemId, fileName: inventoryImages.fileName })
      .from(inventoryImages)
      .where(inArray(inventoryImages.itemId, ids))
      .orderBy(inventoryImages.createdAt),
  ]);
  const s = new Map<string, typeof specs>();
  const i = new Map<string, typeof images>();
  for (const x of specs) s.set(x.itemId, [...(s.get(x.itemId) ?? []), x]);
  for (const x of images) i.set(x.itemId, [...(i.get(x.itemId) ?? []), x]);
  return { specs: s, images: i };
}

export function serializeItem(
  item: InventoryItem,
  specs: (typeof inventorySpecs.$inferSelect)[] = [],
  images: { id: string; fileName: string }[] = [],
) {
  return {
    id: item.id,
    code: item.code,
    name: item.name,
    manufacturer: item.manufacturer,
    partNumber: item.partNumber,
    modelNumber: item.modelNumber,
    sku: item.sku,
    category: item.category,
    description: item.description,
    condition: item.condition,
    conditionNotes: item.conditionNotes,
    quantityAvailable: item.quantityAvailable,
    quantityReserved: item.quantityReserved,
    quantityFree: item.quantityAvailable - item.quantityReserved,
    minOrderQuantity: item.minOrderQuantity,
    unit: item.unit,
    priceMinor: item.priceMinor,
    currency: item.currency,
    status: item.status,
    visibility: item.visibility,
    storageLocation: item.storageLocation,
    lastVerifiedAt: item.lastVerifiedAt,
    stockConfidence: stockConfidence(item),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    specs: specs.map((s) => ({ id: s.id, key: s.key, label: s.label, value: s.valueText, unit: s.unit })),
    images: images.map((im) => ({ id: im.id, url: `/uploads/inventory/${im.fileName}` })),
  };
}

export async function getOwnItem(itemId: string, orgId: string) {
  const item = await loadOwned(itemId, orgId);
  const { specs, images } = await specsAndImages([item.id]);
  return serializeItem(item, specs.get(item.id), images.get(item.id));
}

/** Public view of another organization's network listing (no private fields such as storage location). */
export async function getNetworkItem(itemId: string, viewerOrgId: string) {
  const rows = await db
    .select({ item: inventoryItems, org: organizations })
    .from(inventoryItems)
    .innerJoin(organizations, eq(organizations.id, inventoryItems.organizationId))
    .where(and(eq(inventoryItems.id, itemId), isNull(inventoryItems.archivedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) throw notFound('Inventory item');
  const own = row.item.organizationId === viewerOrgId;
  if (!own && (row.item.visibility !== 'network' || row.org.suspendedAt)) throw notFound('Inventory item');
  const { specs, images } = await specsAndImages([row.item.id]);
  const full = serializeItem(row.item, specs.get(row.item.id), images.get(row.item.id));
  const { storageLocation: _s, sku: _k, quantityReserved: _r, ...publicFields } = full;
  return {
    ...(own ? full : publicFields),
    isOwn: own,
    supplier: {
      id: row.org.id,
      name: row.org.name,
      type: row.org.type,
      verificationStatus: row.org.verificationStatus,
      city: row.org.city,
      country: row.org.country,
      latitude: row.org.latitude,
      longitude: row.org.longitude,
      phone: row.org.phone,
      contactEmail: row.org.contactEmail,
    },
  };
}

export async function listOwnItems(orgId: string, q: z.output<typeof listQuerySchema>) {
  const filters: (SQL | undefined)[] = [eq(inventoryItems.organizationId, orgId), isNull(inventoryItems.archivedAt)];
  if (q.q) {
    const p = `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`;
    filters.push(
      or(
        like(sql`lower(${inventoryItems.name})`, p),
        like(sql`lower(coalesce(${inventoryItems.partNumber}, ''))`, p),
        like(sql`lower(coalesce(${inventoryItems.manufacturer}, ''))`, p),
        like(sql`lower(coalesce(${inventoryItems.sku}, ''))`, p),
        like(sql`lower(coalesce(${inventoryItems.modelNumber}, ''))`, p),
      ),
    );
  }
  if (q.category) filters.push(eq(inventoryItems.category, q.category));
  if (q.condition) filters.push(eq(inventoryItems.condition, q.condition));
  if (q.status) filters.push(eq(inventoryItems.status, q.status));
  if (q.stale === 'true') {
    filters.push(or(isNull(inventoryItems.lastVerifiedAt), lt(inventoryItems.lastVerifiedAt, daysAgo(env.STOCK_STALE_DAYS))));
  }
  const where = and(...filters);
  const col = {
    updated: inventoryItems.updatedAt,
    name: inventoryItems.name,
    quantity: inventoryItems.quantityAvailable,
    verified: inventoryItems.lastVerifiedAt,
  }[q.sort];
  const order = q.dir === 'asc' ? asc(col) : desc(col);

  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(inventoryItems)
      .where(where)
      .orderBy(order, asc(inventoryItems.id))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(inventoryItems).where(where),
  ]);
  const { specs, images } = await specsAndImages(rows.map((r) => r.id));
  return {
    items: rows.map((r) => serializeItem(r, specs.get(r.id), images.get(r.id))),
    total: totals[0]?.n ?? 0,
  };
}

export async function inventorySummary(orgId: string) {
  const rows = await db
    .select({
      status: inventoryItems.status,
      items: count(),
      units: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable}), 0)`,
      reserved: sql<number>`coalesce(sum(${inventoryItems.quantityReserved}), 0)`,
    })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.organizationId, orgId), isNull(inventoryItems.archivedAt)))
    .groupBy(inventoryItems.status);
  const [stale] = await db
    .select({ n: count() })
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.organizationId, orgId),
        isNull(inventoryItems.archivedAt),
        or(isNull(inventoryItems.lastVerifiedAt), lt(inventoryItems.lastVerifiedAt, daysAgo(env.STOCK_STALE_DAYS))),
      ),
    );
  return { byStatus: rows, staleCount: stale?.n ?? 0 };
}

/* --------------------------- Reservations --------------------------- */

/**
 * Atomically reserves stock. The conditional UPDATE only succeeds when enough free stock
 * exists at the moment of execution, so concurrent acceptances cannot oversell.
 */
export async function reserveStock(tx: DbOrTx, itemId: string, qty: number): Promise<boolean> {
  const res = await tx
    .update(inventoryItems)
    .set({
      quantityReserved: sql`${inventoryItems.quantityReserved} + ${qty}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(inventoryItems.id, itemId),
        isNull(inventoryItems.archivedAt),
        sql`${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved} >= ${qty}`,
      ),
    );
  if (res.rowsAffected !== 1) return false;
  await refreshStatus(tx, itemId);
  return true;
}

export async function releaseStock(tx: DbOrTx, itemId: string, qty: number): Promise<void> {
  await tx
    .update(inventoryItems)
    .set({ quantityReserved: sql`max(0, ${inventoryItems.quantityReserved} - ${qty})`, updatedAt: new Date() })
    .where(eq(inventoryItems.id, itemId));
  await refreshStatus(tx, itemId);
}

/** Completes a sale: reserved units leave stock. */
export async function consumeStock(tx: DbOrTx, itemId: string, qty: number): Promise<void> {
  await tx
    .update(inventoryItems)
    .set({
      quantityReserved: sql`max(0, ${inventoryItems.quantityReserved} - ${qty})`,
      quantityAvailable: sql`max(0, ${inventoryItems.quantityAvailable} - ${qty})`,
      updatedAt: new Date(),
    })
    .where(eq(inventoryItems.id, itemId));
  await refreshStatus(tx, itemId);
}

async function refreshStatus(tx: DbOrTx, itemId: string): Promise<void> {
  const item = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId) });
  if (!item) return;
  const status = deriveStatus(item, item.status === 'unavailable' && item.quantityAvailable > 0 && item.quantityReserved === 0);
  if (status !== item.status) await tx.update(inventoryItems).set({ status }).where(eq(inventoryItems.id, itemId));
}
