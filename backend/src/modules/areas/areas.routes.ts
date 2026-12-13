import { Router } from 'express';
import { and, count, eq, gt, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { inventoryItems, organizations } from '../../db/schema.js';
import { notFound } from '../../lib/errors.js';
import { ok } from '../../lib/http.js';

/**
 * Industrial areas (MIDC Hingna, MIHAN, MIDC Chakan, …). PARTLINK grows one cluster at a time: the
 * businesses of an area list their stock, then invite their neighbours. Public, so the landing page
 * and the sign-up form can show how far each area has got.
 */
export const areasRouter = Router();

areasRouter.get('/', async (_req, res) => {
  const active = and(isNotNull(organizations.industrialArea), ne(organizations.type, 'platform'), isNull(organizations.suspendedAt));
  const [orgRows, stockRows] = await Promise.all([
    db
      .select({ area: organizations.industrialArea, type: organizations.type, n: count() })
      .from(organizations)
      .where(active)
      .groupBy(organizations.industrialArea, organizations.type),
    db
      .select({
        area: organizations.industrialArea,
        listings: count(inventoryItems.id),
        units: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}), 0)`,
      })
      .from(inventoryItems)
      .innerJoin(organizations, eq(organizations.id, inventoryItems.organizationId))
      .where(
        and(
          active,
          eq(inventoryItems.visibility, 'network'),
          isNull(inventoryItems.archivedAt),
          gt(sql`${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}`, 0),
        ),
      )
      .groupBy(organizations.industrialArea),
  ]);

  type Area = { name: string; businesses: number; factories: number; suppliers: number; repairShops: number; listings: number; unitsFree: number };
  const areas = new Map<string, Area>();
  const get = (name: string) => {
    let a = areas.get(name);
    if (!a) areas.set(name, (a = { name, businesses: 0, factories: 0, suppliers: 0, repairShops: 0, listings: 0, unitsFree: 0 }));
    return a;
  };
  for (const r of orgRows) {
    if (!r.area) continue;
    const a = get(r.area);
    a.businesses += r.n;
    if (r.type === 'factory') a.factories += r.n;
    else if (r.type === 'supplier') a.suppliers += r.n;
    else if (r.type === 'repair_shop') a.repairShops += r.n;
  }
  for (const r of stockRows) {
    if (!r.area || !areas.has(r.area)) continue;
    const a = get(r.area);
    a.listings = r.listings;
    a.unitsFree = Number(r.units);
  }
  ok(res, [...areas.values()].sort((x, y) => y.businesses - x.businesses || y.listings - x.listings || x.name.localeCompare(y.name)));
});

/** Who sent an invitation link, shown on the sign-up page ("Invited by …"). */
areasRouter.get('/invite/:orgId', async (req, res) => {
  const org = await db.query.organizations.findFirst({
    where: and(eq(organizations.id, req.params.orgId), isNull(organizations.suspendedAt)),
    columns: { name: true, type: true, industrialArea: true, city: true },
  });
  if (!org || org.type === 'platform') throw notFound('Invitation');
  ok(res, { name: org.name, industrialArea: org.industrialArea, city: org.city });
});
