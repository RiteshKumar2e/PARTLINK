import { and, count, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  inventoryItems,
  listingReports,
  organizations,
  partRequests,
  procurements,
  quotations,
  requestMatches,
  users,
  type Organization,
} from '../../db/schema.js';
import { env } from '../../config/env.js';
import { daysAgo } from '../../lib/time.js';
import { can } from '../permissions.js';

/**
 * Every metric carries a `basis`:
 *  - measured:  computed directly from PARTLINK records
 *  - estimated: derived from records plus a stated assumption (documented in `method`)
 * Nothing here is simulated.
 */
export interface Metric {
  key: string;
  label: string;
  value: number | null;
  unit?: string;
  basis: 'measured' | 'estimated';
  method: string;
}

const num = (v: unknown) => (v == null ? null : Number(v));
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

async function monthlySeries(orgId: string | null) {
  const since = daysAgo(180);
  const month = (col: unknown) => sql<string>`strftime('%Y-%m', ${col} / 1000, 'unixepoch')`;
  const reqWhere = and(gte(partRequests.createdAt, since), orgId ? eq(partRequests.organizationId, orgId) : undefined);
  const procWhere = and(
    eq(procurements.status, 'completed'),
    gte(procurements.completedAt, since),
    orgId ? sql`(${procurements.buyerOrgId} = ${orgId} or ${procurements.supplierOrgId} = ${orgId})` : undefined,
  );
  const [reqs, procs] = await Promise.all([
    db.select({ month: month(partRequests.createdAt), n: count() }).from(partRequests).where(reqWhere).groupBy(month(partRequests.createdAt)),
    db.select({ month: month(procurements.completedAt), n: count() }).from(procurements).where(procWhere).groupBy(month(procurements.completedAt)),
  ]);
  const months: string[] = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 5; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    months.push(m.toISOString().slice(0, 7));
  }
  return months.map((m) => ({
    month: m,
    requests: reqs.find((r) => r.month === m)?.n ?? 0,
    completed: procs.find((p) => p.month === m)?.n ?? 0,
  }));
}

export async function orgAnalytics(org: Organization) {
  const buyerMetrics: Metric[] = [];
  const supplierMetrics: Metric[] = [];

  if (can(org.type, 'requests.create')) {
    const [statusRows, firstQuote, matched, completedCritical] = await Promise.all([
      db.select({ status: partRequests.status, n: count() }).from(partRequests).where(eq(partRequests.organizationId, org.id)).groupBy(partRequests.status),
      db
        .select({
          avgHours: sql<number | null>`avg((select min(${quotations.createdAt}) from ${quotations} where ${quotations.requestId} = ${partRequests.id}) - ${partRequests.createdAt}) / 3600000.0`,
          n: sql<number>`count(*)`,
        })
        .from(partRequests)
        .where(
          and(
            eq(partRequests.organizationId, org.id),
            sql`exists (select 1 from ${quotations} where ${quotations.requestId} = ${partRequests.id})`,
          ),
        ),
      db
        .select({ n: count() })
        .from(partRequests)
        .where(and(eq(partRequests.organizationId, org.id), sql`${partRequests.matchCount} > 0`)),
      db
        .select({
          hoursToAccept: sql<number>`(${procurements.createdAt} - ${partRequests.createdAt}) / 3600000.0`,
        })
        .from(procurements)
        .innerJoin(partRequests, eq(partRequests.id, procurements.requestId))
        .where(
          and(
            eq(procurements.buyerOrgId, org.id),
            eq(procurements.status, 'completed'),
            inArray(partRequests.urgency, ['critical', 'high']),
          ),
        ),
    ]);
    const by = Object.fromEntries(statusRows.map((r) => [r.status, r.n])) as Record<string, number>;
    const total = statusRows.reduce((s, r) => s + r.n, 0);
    const active = ['open', 'matching', 'quoted', 'accepted', 'fulfilment'].reduce((s, k) => s + (by[k] ?? 0), 0);
    const closed = (by.completed ?? 0) + (by.cancelled ?? 0) + (by.expired ?? 0);
    const baseline = env.DOWNTIME_BASELINE_HOURS;
    const avoided = completedCritical.reduce((s, r) => s + Math.max(0, baseline - Number(r.hoursToAccept)), 0);

    buyerMetrics.push(
      { key: 'active_requests', label: 'Active requests', value: active, basis: 'measured', method: 'Requests not yet completed, cancelled or expired.' },
      { key: 'matched_share', label: 'Requests with matches', value: pct(matched[0]?.n ?? 0, total), unit: '%', basis: 'measured', method: 'Share of your requests where the matching engine found at least one exact, specification or alternative listing.' },
      { key: 'first_quote_hours', label: 'Avg. time to first quotation', value: num(firstQuote[0]?.avgHours) === null ? null : Math.round(Number(firstQuote[0]!.avgHours) * 10) / 10, unit: 'h', basis: 'measured', method: 'Mean hours from request creation to the first quotation, over requests that received one.' },
      { key: 'completion_rate', label: 'Request completion rate', value: pct(by.completed ?? 0, closed), unit: '%', basis: 'measured', method: 'Completed ÷ (completed + cancelled + expired) requests.' },
      { key: 'completed_procurements', label: 'Successful procurements', value: by.completed ?? 0, basis: 'measured', method: 'Requests that reached completed status (receipt confirmed).' },
      { key: 'downtime_avoided', label: 'Est. downtime avoided', value: Math.round(avoided), unit: 'h', basis: 'estimated', method: `For completed critical/high requests: max(0, ${baseline} h assumed conventional sourcing time − actual hours from request to accepted quotation). The baseline is a configurable assumption (DOWNTIME_BASELINE_HOURS), not a measurement.` },
    );
  }

  if (can(org.type, 'inventory.manage')) {
    const [inv, stale, quoteStats, sold, matches30] = await Promise.all([
      db
        .select({
          listings: count(),
          free: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}), 0)`,
          reserved: sql<number>`coalesce(sum(${inventoryItems.quantityReserved}), 0)`,
          onHand: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable}), 0)`,
        })
        .from(inventoryItems)
        .where(and(eq(inventoryItems.organizationId, org.id), isNull(inventoryItems.archivedAt))),
      db
        .select({ n: count() })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.organizationId, org.id),
            isNull(inventoryItems.archivedAt),
            sql`(${inventoryItems.lastVerifiedAt} is null or ${inventoryItems.lastVerifiedAt} < ${daysAgo(env.STOCK_STALE_DAYS).getTime()})`,
          ),
        ),
      db
        .select({
          submitted: count(),
          accepted: sql<number>`sum(case when ${quotations.status} = 'accepted' then 1 else 0 end)`,
          rejected: sql<number>`sum(case when ${quotations.status} = 'rejected' then 1 else 0 end)`,
          avgResponseHours: sql<number | null>`avg((${quotations.createdAt} - ${partRequests.createdAt}) / 3600000.0)`,
        })
        .from(quotations)
        .innerJoin(partRequests, eq(partRequests.id, quotations.requestId))
        .where(eq(quotations.supplierOrgId, org.id)),
      db
        .select({ units: sql<number>`coalesce(sum(${procurements.quantity}), 0)`, n: count() })
        .from(procurements)
        .where(and(eq(procurements.supplierOrgId, org.id), eq(procurements.status, 'completed'))),
      db
        .select({ n: sql<number>`count(distinct ${requestMatches.requestId})` })
        .from(requestMatches)
        .where(and(eq(requestMatches.organizationId, org.id), gte(requestMatches.createdAt, daysAgo(30)))),
    ]);
    const i = inv[0];
    const q = quoteStats[0];
    const soldUnits = Number(sold[0]?.units ?? 0);
    const reserved = Number(i?.reserved ?? 0);
    const onHand = Number(i?.onHand ?? 0);
    supplierMetrics.push(
      { key: 'listings', label: 'Active listings', value: i?.listings ?? 0, basis: 'measured', method: 'Non-archived inventory items.' },
      { key: 'units_free', label: 'Units free to sell', value: Number(i?.free ?? 0), basis: 'measured', method: 'On-hand quantity minus quantity reserved for accepted orders.' },
      { key: 'stale_listings', label: 'Listings needing stock check', value: stale[0]?.n ?? 0, basis: 'measured', method: `Never verified, or last verified more than ${env.STOCK_STALE_DAYS} days ago.` },
      { key: 'matched_requests_30d', label: 'Matching requests (30 days)', value: Number(matches30[0]?.n ?? 0), basis: 'measured', method: 'Distinct requests routed to you by the matching engine in the last 30 days.' },
      { key: 'avg_response_hours', label: 'Avg. response time', value: q?.avgResponseHours == null ? null : Math.round(Number(q.avgResponseHours) * 10) / 10, unit: 'h', basis: 'measured', method: 'Mean hours between a request being created and your quotation on it.' },
      { key: 'quote_acceptance', label: 'Quotation acceptance rate', value: pct(Number(q?.accepted ?? 0), Number(q?.accepted ?? 0) + Number(q?.rejected ?? 0)), unit: '%', basis: 'measured', method: 'Accepted ÷ (accepted + declined) quotations.' },
      { key: 'utilization', label: 'Inventory utilization', value: pct(soldUnits + reserved, onHand + soldUnits), unit: '%', basis: 'measured', method: 'Units sold through PARTLINK plus units reserved, divided by current on-hand units plus units sold.' },
    );
  }

  return { buyer: buyerMetrics, supplier: supplierMetrics, monthly: await monthlySeries(org.id), generatedAt: new Date() };
}

export async function platformAnalytics() {
  const [orgs, userCount, reqs, procs, quotes, reports, inv] = await Promise.all([
    db.select({ type: organizations.type, status: organizations.verificationStatus, n: count() }).from(organizations).groupBy(organizations.type, organizations.verificationStatus),
    db.select({ n: count() }).from(users),
    db.select({ status: partRequests.status, n: count() }).from(partRequests).groupBy(partRequests.status),
    db.select({ status: procurements.status, n: count(), currency: procurements.currency, value: sql<number>`sum(${procurements.totalMinor})` }).from(procurements).groupBy(procurements.status, procurements.currency),
    db.select({ n: count(), avgHours: sql<number | null>`avg((${quotations.createdAt} - ${partRequests.createdAt}) / 3600000.0)` }).from(quotations).innerJoin(partRequests, eq(partRequests.id, quotations.requestId)),
    db.select({ n: count() }).from(listingReports).where(eq(listingReports.status, 'open')),
    db.select({ n: count(), units: sql<number>`coalesce(sum(${inventoryItems.quantityAvailable} - ${inventoryItems.quantityReserved}), 0)` }).from(inventoryItems).where(isNull(inventoryItems.archivedAt)),
  ]);
  const pendingVerification = orgs.filter((o) => o.status === 'pending').reduce((s, o) => s + o.n, 0);
  const businesses = orgs.filter((o) => o.type !== 'platform').reduce((s, o) => s + o.n, 0);
  const byReq = Object.fromEntries(reqs.map((r) => [r.status, r.n])) as Record<string, number>;
  const closed = (byReq.completed ?? 0) + (byReq.cancelled ?? 0) + (byReq.expired ?? 0);
  return {
    metrics: [
      { key: 'businesses', label: 'Registered businesses', value: businesses, basis: 'measured', method: 'Factory, supplier and repair-shop organizations.' },
      { key: 'pending_verification', label: 'Awaiting verification', value: pendingVerification, basis: 'measured', method: 'Organizations with pending verification status.' },
      { key: 'users', label: 'User accounts', value: userCount[0]?.n ?? 0, basis: 'measured', method: 'All user accounts.' },
      { key: 'listings', label: 'Active listings', value: inv[0]?.n ?? 0, basis: 'measured', method: 'Non-archived inventory items across all organizations.' },
      { key: 'active_requests', label: 'Active requests', value: ['open', 'matching', 'quoted', 'accepted', 'fulfilment'].reduce((s, k) => s + (byReq[k] ?? 0), 0), basis: 'measured', method: 'Requests not yet closed.' },
      { key: 'completion_rate', label: 'Completion rate', value: pct(byReq.completed ?? 0, closed), unit: '%', basis: 'measured', method: 'Completed ÷ closed requests.' },
      { key: 'avg_response', label: 'Avg. supplier response', value: quotes[0]?.avgHours == null ? null : Math.round(Number(quotes[0].avgHours) * 10) / 10, unit: 'h', basis: 'measured', method: 'Mean hours from request creation to each quotation.' },
      { key: 'open_reports', label: 'Open listing reports', value: reports[0]?.n ?? 0, basis: 'measured', method: 'Reports awaiting moderation.' },
    ] satisfies Metric[],
    organizations: orgs,
    requestsByStatus: reqs,
    procurementsByStatus: procs.map((p) => ({ ...p, value: Number(p.value ?? 0) })),
    monthly: await monthlySeries(null),
  };
}
