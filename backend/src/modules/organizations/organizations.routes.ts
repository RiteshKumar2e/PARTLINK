import { Router } from 'express';
import { and, asc, count, desc, eq, gt, isNull, like, max, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { inventoryItems, organizations, sessions, users } from '../../db/schema.js';
import { auth, requireAuth, requireOrgAdmin, requirePermission, requireVerifiedAccess } from '../../middleware/auth.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { boundingBox, distanceKm } from '../../lib/geo.js';
import { noContent, ok } from '../../lib/http.js';
import { optionalText, parse } from '../../lib/validate.js';
import { recordAudit } from '../audit/audit.service.js';
import { emailSchema, locationSchema } from '../auth/auth.schemas.js';
import { hashPassword, sendPasswordSetupEmail } from '../auth/auth.service.js';
import { newToken } from '../../lib/ids.js';
import { CATEGORY_KEYS } from '../inventory/categories.js';
import { serializeItem } from '../inventory/inventory.service.js';
import { businessInvitationsRouter } from './business-invitations.js';

export const organizationsRouter = Router();
organizationsRouter.use(requireAuth);
organizationsRouter.use('/me/business-invitations', businessInvitationsRouter);

const profileSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: optionalText(2000),
    contactEmail: emailSchema.nullable().optional(),
    phone: optionalText(40),
    website: optionalText(200),
    registrationNumber: optionalText(60),
  })
  .extend(locationSchema.shape)
  .partial();

function serializeOrg(o: typeof organizations.$inferSelect) {
  return {
    id: o.id,
    name: o.name,
    type: o.type,
    verificationStatus: o.verificationStatus,
    verificationNote: o.verificationNote,
    description: o.description,
    contactEmail: o.contactEmail,
    phone: o.phone,
    website: o.website,
    registrationNumber: o.registrationNumber,
    addressLine: o.addressLine,
    city: o.city,
    region: o.region,
    country: o.country,
    postalCode: o.postalCode,
    latitude: o.latitude,
    longitude: o.longitude,
    industrialArea: o.industrialArea,
    isDemo: o.isDemo,
    createdAt: o.createdAt,
  };
}

organizationsRouter.get('/me', async (req, res) => {
  const { org } = auth(req);
  const members = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      jobTitle: users.jobTitle,
      memberRole: users.memberRole,
      emailVerified: sql<boolean>`${users.emailVerifiedAt} is not null`,
      lastLoginAt: users.lastLoginAt,
      disabled: sql<boolean>`${users.disabledAt} is not null`,
    })
    .from(users)
    .where(eq(users.organizationId, org.id))
    .orderBy(asc(users.createdAt));
  ok(res, { ...serializeOrg(org), members: members.map((m) => ({ ...m, emailVerified: Boolean(m.emailVerified), disabled: Boolean(m.disabled) })) });
});

organizationsRouter.patch('/me', requireOrgAdmin, async (req, res) => {
  const input = parse(profileSchema, req.body);
  const a = auth(req);
  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ ...input, updatedAt: new Date() }).where(eq(organizations.id, a.org.id));
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: 'organization.updated',
      entityType: 'organization',
      entityId: a.org.id,
      summary: `Profile updated (${Object.keys(input).join(', ')})`,
    });
  });
  const [org] = await db.select().from(organizations).where(eq(organizations.id, a.org.id));
  ok(res, serializeOrg(org!));
});

organizationsRouter.post('/me/members', requireOrgAdmin, async (req, res) => {
  const input = parse(
    z.object({
      fullName: z.string().trim().min(2).max(120),
      email: emailSchema,
      jobTitle: optionalText(120),
      memberRole: z.enum(['admin', 'member']).default('member'),
    }),
    req.body,
  );
  const a = auth(req);
  const existing = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (existing) throw conflict('A user with this email already exists.');
  const id = newId();
  // Unusable random password until the invitee sets one through the emailed link.
  await db.insert(users).values({
    id,
    organizationId: a.org.id,
    email: input.email,
    passwordHash: await hashPassword(newToken()),
    fullName: input.fullName,
    jobTitle: input.jobTitle,
    memberRole: input.memberRole,
  });
  await recordAudit(db, {
    actorUserId: a.user.id,
    actorOrgId: a.org.id,
    action: 'member.invited',
    entityType: 'organization',
    entityId: a.org.id,
    summary: `Invited ${input.fullName} as ${input.memberRole}`,
  });
  const devInviteUrl = await sendPasswordSetupEmail({ id, email: input.email, fullName: input.fullName }, 'invite');
  ok(res, { id, devInviteUrl }, 201);
});

organizationsRouter.delete('/me/members/:userId', requireOrgAdmin, async (req, res) => {
  const a = auth(req);
  if (req.params.userId === a.user.id) throw badRequest('You cannot remove yourself.');
  const member = await db.query.users.findFirst({
    where: and(eq(users.id, req.params.userId), eq(users.organizationId, a.org.id)),
  });
  if (!member) throw notFound('Member');
  await db.transaction(async (tx) => {
    await tx.update(users).set({ disabledAt: new Date() }).where(eq(users.id, member.id));
    await tx.delete(sessions).where(eq(sessions.userId, member.id));
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: 'member.disabled',
      entityType: 'organization',
      entityId: a.org.id,
      summary: `Disabled access for ${member.fullName}`,
    });
  });
  noContent(res);
});

/* ------------------------------ Network discovery ------------------------------ */

const networkQuery = z.object({
  radiusKm: z.coerce.number().int().min(1).max(5000).default(150),
  category: z.enum(CATEGORY_KEYS).optional(),
  q: z.string().trim().max(120).optional(),
  type: z.enum(['factory', 'supplier', 'repair_shop']).optional(),
  verifiedOnly: z.enum(['true', 'false']).optional(),
  area: z.string().trim().max(120).optional(),
});

organizationsRouter.get('/network', requirePermission('network.view'), requireVerifiedAccess, async (req, res) => {
  const q = parse(networkQuery, req.query);
  const { org } = auth(req);
  // Without a location (the PARTLINK admin organization, for example) there is no "nearby": list the whole
  // network instead, with no distances.
  const origin = org.latitude != null && org.longitude != null ? { lat: org.latitude, lng: org.longitude } : null;
  const bb = origin ? boundingBox(origin, q.radiusKm) : null;

  const itemFilter = and(
    eq(inventoryItems.organizationId, organizations.id),
    eq(inventoryItems.visibility, 'network'),
    isNull(inventoryItems.archivedAt),
    ne(inventoryItems.status, 'unavailable'),
    gt(sql`${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}`, 0),
    q.category ? eq(inventoryItems.category, q.category) : undefined,
    q.q
      ? or(
          like(sql`lower(${inventoryItems.name})`, `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`),
          like(sql`lower(coalesce(${inventoryItems.partNumber}, ''))`, `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`),
        )
      : undefined,
  );

  const rows = await db
    .select({
      org: organizations,
      listings: count(inventoryItems.id),
      units: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}), 0)`,
      lastVerifiedAt: max(inventoryItems.lastVerifiedAt),
    })
    .from(organizations)
    .leftJoin(inventoryItems, itemFilter)
    .where(
      and(
        ne(organizations.id, org.id),
        ne(organizations.type, 'platform'),
        isNull(organizations.suspendedAt),
        bb ? sql`${organizations.latitude} between ${bb.minLat} and ${bb.maxLat}` : undefined,
        bb ? sql`${organizations.longitude} between ${bb.minLng} and ${bb.maxLng}` : undefined,
        q.type ? eq(organizations.type, q.type) : undefined,
        q.verifiedOnly === 'true' ? eq(organizations.verificationStatus, 'verified') : undefined,
        q.area ? eq(organizations.industrialArea, q.area) : undefined,
      ),
    )
    .groupBy(organizations.id);

  const filtered = rows
    .map((r) => ({
      ...serializeOrg(r.org),
      distanceKm:
        origin && r.org.latitude != null && r.org.longitude != null
          ? Math.round(distanceKm(origin, { lat: r.org.latitude, lng: r.org.longitude }) * 10) / 10
          : null,
      listings: r.listings,
      unitsFree: Number(r.units),
      lastStockVerifiedAt: r.lastVerifiedAt ? new Date(Number(r.lastVerifiedAt)) : null,
    }))
    .filter((r) => (r.distanceKm == null ? !origin : r.distanceKm <= q.radiusKm) && (!(q.category || q.q) || r.listings > 0))
    .sort((a, b) => (origin ? (a.distanceKm ?? 0) - (b.distanceKm ?? 0) : a.name.localeCompare(b.name)));

  ok(res, { origin: origin ? { ...origin, name: org.name } : null, radiusKm: origin ? q.radiusKm : null, organizations: filtered });
});

organizationsRouter.get('/:id', requirePermission('network.view'), requireVerifiedAccess, async (req, res) => {
  const { org: viewer } = auth(req);
  const target = await db.query.organizations.findFirst({ where: eq(organizations.id, req.params.id) });
  if (!target || target.type === 'platform' || (target.suspendedAt && viewer.type !== 'platform')) throw notFound('Organization');
  const items = await db
    .select()
    .from(inventoryItems)
    .where(
      and(
        eq(inventoryItems.organizationId, target.id),
        eq(inventoryItems.visibility, 'network'),
        isNull(inventoryItems.archivedAt),
        ne(inventoryItems.status, 'unavailable'),
      ),
    )
    .orderBy(desc(inventoryItems.lastVerifiedAt))
    .limit(100);
  const { contactEmail, phone, registrationNumber: _r, verificationNote: _v, ...publicProfile } = serializeOrg(target);
  ok(res, {
    ...publicProfile,
    contactEmail,
    phone,
    distanceKm:
      viewer.latitude != null && viewer.longitude != null && target.latitude != null && target.longitude != null
        ? Math.round(distanceKm({ lat: viewer.latitude, lng: viewer.longitude }, { lat: target.latitude, lng: target.longitude }) * 10) / 10
        : null,
    listings: items.map((i) => {
      const { storageLocation: _s, sku: _k, quantityReserved: _q, ...pub } = serializeItem(i);
      return pub;
    }),
  });
});

