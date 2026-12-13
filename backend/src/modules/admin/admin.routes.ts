import { Router } from 'express';
import { and, count, desc, eq, like, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { inventoryItems, listingReports, organizations, partRequests, sessions, users, ORG_TYPES, VERIFICATION_STATUSES, REPORT_STATUSES, REQUEST_STATUSES } from '../../db/schema.js';
import { auth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { noContent, ok, paged } from '../../lib/http.js';
import { optionalText, pageQuery, parse } from '../../lib/validate.js';
import { recentAudit, recordAudit } from '../audit/audit.service.js';
import { notifyOrgs } from '../notifications/notifications.service.js';
import { emailChannel, textChannel } from '../notifications/channels.js';
import { platformAnalytics } from '../analytics/analytics.service.js';
import { listProcurements } from '../procurements/procurements.service.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requirePermission('admin.access'));

const like_ = (s: string) => `%${s.toLowerCase().replace(/[%_]/g, '')}%`;

adminRouter.get('/overview', async (_req, res) => {
  ok(res, {
    ...(await platformAnalytics()),
    channels: [emailChannel, textChannel].map((c) => ({ name: c.name, enabled: c.enabled, status: c.status })),
  });
});

adminRouter.get('/organizations', async (req, res) => {
  const q = parse(
    pageQuery.extend({
      q: z.string().trim().max(120).optional(),
      type: z.enum(ORG_TYPES).optional(),
      status: z.enum(VERIFICATION_STATUSES).optional(),
    }),
    req.query,
  );
  const where = and(
    // The platform's own organization cannot be verified or suspended, so it is not listed for review.
    ne(organizations.type, 'platform'),
    q.q ? or(like(sql`lower(${organizations.name})`, like_(q.q)), like(sql`lower(coalesce(${organizations.city}, ''))`, like_(q.q))) : undefined,
    q.type ? eq(organizations.type, q.type) : undefined,
    q.status ? eq(organizations.verificationStatus, q.status) : undefined,
  );
  const [rows, totals] = await Promise.all([
    db
      .select({
        org: organizations,
        members: sql<number>`(select count(*) from ${users} where ${users.organizationId} = ${organizations.id})`,
        listings: sql<number>`(select count(*) from ${inventoryItems} where ${inventoryItems.organizationId} = ${organizations.id} and ${inventoryItems.archivedAt} is null)`,
        requests: sql<number>`(select count(*) from ${partRequests} where ${partRequests.organizationId} = ${organizations.id})`,
      })
      .from(organizations)
      .where(where)
      .orderBy(sql`case ${organizations.verificationStatus} when 'pending' then 0 else 1 end`, desc(organizations.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(organizations).where(where),
  ]);
  paged(
    res,
    rows.map((r) => ({
      id: r.org.id,
      name: r.org.name,
      type: r.org.type,
      verificationStatus: r.org.verificationStatus,
      verificationNote: r.org.verificationNote,
      registrationNumber: r.org.registrationNumber,
      city: r.org.city,
      country: r.org.country,
      industrialArea: r.org.industrialArea,
      contactEmail: r.org.contactEmail,
      isDemo: r.org.isDemo,
      suspended: Boolean(r.org.suspendedAt),
      createdAt: r.org.createdAt,
      members: Number(r.members),
      listings: Number(r.listings),
      requests: Number(r.requests),
    })),
    { page: q.page, pageSize: q.pageSize, total: totals[0]?.n ?? 0 },
  );
});

adminRouter.post('/organizations/:id/verification', async (req, res) => {
  const body = parse(z.object({ status: z.enum(['verified', 'rejected', 'pending']), note: optionalText(500) }), req.body);
  const a = auth(req);
  const target = await db.query.organizations.findFirst({ where: eq(organizations.id, req.params.id) });
  if (!target || target.type === 'platform') throw notFound('Organization');
  await db.transaction(async (tx) => {
    await tx
      .update(organizations)
      .set({ verificationStatus: body.status, verificationNote: body.note, updatedAt: new Date() })
      .where(eq(organizations.id, target.id));
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: `organization.${body.status}`,
      entityType: 'organization',
      entityId: target.id,
      summary: `${target.name}: verification ${body.status}${body.note ? ` — ${body.note}` : ''}`,
    });
    await notifyOrgs(tx, [target.id], {
      type: 'org.verification',
      title: body.status === 'verified' ? 'Your business is now verified on PARTLINK' : `Verification status: ${body.status}`,
      body: body.note ?? undefined,
      link: '/app/settings',
      email: true,
    });
  });
  noContent(res);
});

adminRouter.post('/organizations/:id/suspension', async (req, res) => {
  const body = parse(z.object({ suspended: z.boolean(), note: optionalText(500) }), req.body);
  const a = auth(req);
  const target = await db.query.organizations.findFirst({ where: eq(organizations.id, req.params.id) });
  if (!target || target.type === 'platform') throw notFound('Organization');
  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ suspendedAt: body.suspended ? new Date() : null }).where(eq(organizations.id, target.id));
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: body.suspended ? 'organization.suspended' : 'organization.reinstated',
      entityType: 'organization',
      entityId: target.id,
      summary: `${target.name} ${body.suspended ? 'suspended' : 'reinstated'}${body.note ? ` — ${body.note}` : ''}`,
    });
  });
  noContent(res);
});

adminRouter.get('/users', async (req, res) => {
  const q = parse(pageQuery.extend({ q: z.string().trim().max(120).optional() }), req.query);
  const where = q.q
    ? or(like(sql`lower(${users.email})`, like_(q.q)), like(sql`lower(${users.fullName})`, like_(q.q)))
    : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        memberRole: users.memberRole,
        emailVerifiedAt: users.emailVerifiedAt,
        lastLoginAt: users.lastLoginAt,
        disabledAt: users.disabledAt,
        orgName: organizations.name,
        orgType: organizations.type,
      })
      .from(users)
      .innerJoin(organizations, eq(organizations.id, users.organizationId))
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(users).where(where),
  ]);
  paged(res, rows, { page: q.page, pageSize: q.pageSize, total: totals[0]?.n ?? 0 });
});

adminRouter.post('/users/:id/access', async (req, res) => {
  const body = parse(z.object({ disabled: z.boolean() }), req.body);
  const a = auth(req);
  if (req.params.id === a.user.id) throw badRequest('You cannot change your own access.');
  const target = await db.query.users.findFirst({ where: eq(users.id, req.params.id) });
  if (!target) throw notFound('User');
  await db.transaction(async (tx) => {
    await tx.update(users).set({ disabledAt: body.disabled ? new Date() : null }).where(eq(users.id, target.id));
    if (body.disabled) await tx.delete(sessions).where(eq(sessions.userId, target.id));
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: body.disabled ? 'user.disabled' : 'user.enabled',
      entityType: 'user',
      entityId: target.id,
      summary: `${target.email} ${body.disabled ? 'disabled' : 'enabled'}`,
    });
  });
  noContent(res);
});

adminRouter.get('/reports', async (req, res) => {
  const q = parse(pageQuery.extend({ status: z.enum(REPORT_STATUSES).default('open') }), req.query);
  const rows = await db
    .select({
      report: listingReports,
      itemName: inventoryItems.name,
      itemPartNumber: inventoryItems.partNumber,
      itemVisibility: inventoryItems.visibility,
      ownerOrgName: organizations.name,
      reporterOrgName: sql<string>`(select name from ${organizations} o2 where o2.id = ${listingReports.reporterOrgId})`,
    })
    .from(listingReports)
    .innerJoin(inventoryItems, eq(inventoryItems.id, listingReports.inventoryItemId))
    .innerJoin(organizations, eq(organizations.id, inventoryItems.organizationId))
    .where(eq(listingReports.status, q.status))
    .orderBy(desc(listingReports.createdAt))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  const [total] = await db.select({ n: count() }).from(listingReports).where(eq(listingReports.status, q.status));
  paged(
    res,
    rows.map((r) => ({ ...r.report, itemName: r.itemName, itemPartNumber: r.itemPartNumber, itemVisibility: r.itemVisibility, ownerOrgName: r.ownerOrgName, reporterOrgName: r.reporterOrgName })),
    { page: q.page, pageSize: q.pageSize, total: total?.n ?? 0 },
  );
});

adminRouter.post('/reports/:id/resolve', async (req, res) => {
  const body = parse(
    z.object({ status: z.enum(['resolved', 'dismissed']), hideListing: z.boolean().default(false), note: optionalText(500) }),
    req.body,
  );
  const a = auth(req);
  const report = await db.query.listingReports.findFirst({ where: eq(listingReports.id, req.params.id) });
  if (!report) throw notFound('Report');
  await db.transaction(async (tx) => {
    await tx
      .update(listingReports)
      .set({ status: body.status, resolutionNote: body.note, resolvedBy: a.user.id, resolvedAt: new Date() })
      .where(eq(listingReports.id, report.id));
    if (body.hideListing) {
      const item = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, report.inventoryItemId) });
      await tx.update(inventoryItems).set({ visibility: 'private' }).where(eq(inventoryItems.id, report.inventoryItemId));
      if (item) {
        await notifyOrgs(tx, [item.organizationId], {
          type: 'stock.reserved',
          title: `Listing hidden from the network: ${item.name}`,
          body: body.note ?? 'A moderator hid this listing after a report. Update it and contact support.',
          link: `/app/inventory/${item.id}`,
        });
      }
    }
    await recordAudit(tx, {
      actorUserId: a.user.id,
      actorOrgId: a.org.id,
      action: `report.${body.status}`,
      entityType: 'inventory_item',
      entityId: report.inventoryItemId,
      summary: `Report ${body.status}${body.hideListing ? '; listing hidden' : ''}${body.note ? ` — ${body.note}` : ''}`,
    });
  });
  noContent(res);
});

adminRouter.get('/requests', async (req, res) => {
  const q = parse(pageQuery.extend({ status: z.enum(REQUEST_STATUSES).optional() }), req.query);
  const where = q.status ? eq(partRequests.status, q.status) : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: partRequests.id,
        reference: partRequests.reference,
        title: partRequests.title,
        urgency: partRequests.urgency,
        status: partRequests.status,
        quantity: partRequests.quantity,
        matchCount: partRequests.matchCount,
        requiredBy: partRequests.requiredBy,
        createdAt: partRequests.createdAt,
        buyerName: organizations.name,
      })
      .from(partRequests)
      .innerJoin(organizations, eq(organizations.id, partRequests.organizationId))
      .where(where)
      .orderBy(desc(partRequests.createdAt))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(partRequests).where(where),
  ]);
  paged(res, rows, { page: q.page, pageSize: q.pageSize, total: totals[0]?.n ?? 0 });
});

adminRouter.get('/procurements', async (req, res) => {
  const q = parse(pageQuery, req.query);
  const { items, total } = await listProcurements(auth(req).org, { role: 'all', page: q.page, pageSize: q.pageSize });
  paged(res, items, { page: q.page, pageSize: q.pageSize, total });
});

adminRouter.get('/audit', async (req, res) => {
  const q = parse(z.object({ limit: z.coerce.number().int().min(1).max(200).default(100), entityType: z.string().max(40).optional() }), req.query);
  ok(res, await recentAudit(q.limit, q.entityType));
});
