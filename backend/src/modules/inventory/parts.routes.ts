import { Router } from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { inventoryImages, inventoryItems, inventorySpecs, organizations } from '../../db/schema.js';
import { AppError, notFound } from '../../lib/errors.js';
import { ok } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { stockConfidence } from './stock.js';
import { isAccessLocked } from '../../middleware/auth.js';

/**
 * GET /api/parts/:code: what a scanned QR label shows. Anyone can see the part, its photos,
 * specifications and stock status. Signed-in network members also see price and available quantity;
 * the owning organization sees everything, including where the part is stored.
 */
export const partsRouter = Router();

const codeSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^PL-[0-9A-F]{8}$/, 'Not a PARTLINK part code.') });

partsRouter.get('/:code', async (req, res) => {
  const { code } = parse(codeSchema, req.params);
  const rows = await db
    .select({ item: inventoryItems, org: organizations })
    .from(inventoryItems)
    .innerJoin(organizations, eq(organizations.id, inventoryItems.organizationId))
    .where(eq(inventoryItems.code, code))
    .limit(1);
  const row = rows[0];
  if (!row) throw notFound('Part');

  const viewerOrg = req.auth?.org;
  const isOwner = viewerOrg?.id === row.item.organizationId;
  if (!isOwner && (row.item.visibility !== 'network' || row.org.suspendedAt)) throw notFound('Part');
  if (row.item.archivedAt && !isOwner) throw new AppError('NOT_FOUND', 'This part is no longer listed on PARTLINK.');

  const [specs, images] = await Promise.all([
    db.select().from(inventorySpecs).where(eq(inventorySpecs.itemId, row.item.id)),
    db
      .select({ id: inventoryImages.id, fileName: inventoryImages.fileName })
      .from(inventoryImages)
      .where(and(inArray(inventoryImages.itemId, [row.item.id])))
      .orderBy(inventoryImages.createdAt),
  ]);

  const i = row.item;
  // Accounts still awaiting verification see the public view of other organizations' parts.
  const isMember = Boolean(req.auth && !isAccessLocked(req.auth.user, req.auth.org));
  const viewer: 'owner' | 'member' | 'public' = isOwner ? 'owner' : isMember ? 'member' : 'public';
  const quantityFree = i.quantityAvailable - i.quantityReserved;

  ok(res, {
    viewer,
    code: i.code,
    name: i.name,
    manufacturer: i.manufacturer,
    partNumber: i.partNumber,
    modelNumber: i.modelNumber,
    category: i.category,
    description: i.description,
    condition: i.condition,
    conditionNotes: i.conditionNotes,
    unit: i.unit,
    status: i.status,
    inStock: i.status === 'available' && quantityFree > 0,
    stockConfidence: stockConfidence(i),
    lastVerifiedAt: i.lastVerifiedAt,
    archived: Boolean(i.archivedAt),
    specs: specs.map((s) => ({ label: s.label, value: s.valueText, unit: s.unit })),
    images: images.map((im) => ({ id: im.id, url: `/uploads/inventory/${im.fileName}` })),
    supplier: {
      id: row.org.id,
      name: row.org.name,
      type: row.org.type,
      verificationStatus: row.org.verificationStatus,
      city: row.org.city,
      region: row.org.region,
      country: row.org.country,
    },
    // Signed-in network members (and the owner).
    ...(viewer !== 'public' && {
      itemId: i.id,
      quantityFree,
      minOrderQuantity: i.minOrderQuantity,
      priceMinor: i.priceMinor,
      currency: i.currency,
    }),
    // The owning organization only.
    ...(viewer === 'owner' && {
      sku: i.sku,
      storageLocation: i.storageLocation,
      quantityAvailable: i.quantityAvailable,
      quantityReserved: i.quantityReserved,
    }),
  });
});
