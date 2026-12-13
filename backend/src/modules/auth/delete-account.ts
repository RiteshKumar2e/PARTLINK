import { and, asc, count, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { inventoryItems, organizations, partRequests, procurements, quotations, users } from '../../db/schema.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { recordAudit } from '../audit/audit.service.js';
import { verifyPassword } from './auth.service.js';

type User = typeof users.$inferSelect;
type Org = typeof organizations.$inferSelect;

export type DeleteOutcome =
  /** Others remain in the organization; only this person's account is removed. */
  | { kind: 'member_removed'; promotedName: string | null }
  /** Last member, no deals on record: the whole organization and its data are gone. */
  | { kind: 'organization_deleted' }
  /** Last member, but other businesses hold deals with it: kept as a closed record so their history stays intact. */
  | { kind: 'organization_closed' };

const OPEN_REQUEST_STATUSES = ['open', 'matching', 'quoted'] as const;

/**
 * Self-service account deletion, open to every role. The password is checked again because the action
 * cannot be undone. Rows created by the user (listings, requests, audit entries) keep existing with their
 * author cleared (the foreign keys are ON DELETE SET NULL); sessions, tokens and notifications cascade.
 */
export async function deleteAccount(user: User, org: Org, password: string): Promise<DeleteOutcome> {
  if (!(await verifyPassword(password, user.passwordHash))) throw badRequest('Password is incorrect.');

  const others = await db
    .select({ id: users.id, fullName: users.fullName, memberRole: users.memberRole })
    .from(users)
    .where(and(eq(users.organizationId, org.id), ne(users.id, user.id), isNull(users.disabledAt)))
    .orderBy(asc(users.createdAt));

  if (others.length > 0) {
    // Never leave an organization without an admin: hand the role to the longest-standing member.
    const needsAdmin = user.memberRole === 'admin' && !others.some((o) => o.memberRole === 'admin');
    const heir = needsAdmin ? others[0]! : null;
    await db.transaction(async (tx) => {
      if (heir) await tx.update(users).set({ memberRole: 'admin', updatedAt: new Date() }).where(eq(users.id, heir.id));
      await tx.delete(users).where(eq(users.id, user.id));
      await recordAudit(tx, {
        actorUserId: null,
        actorOrgId: org.id,
        action: 'account.deleted',
        entityType: 'organization',
        entityId: org.id,
        summary: `${user.fullName} deleted their account${heir ? `; ${heir.fullName} is now an admin` : ''}`,
      });
    });
    return { kind: 'member_removed', promotedName: heir?.fullName ?? null };
  }

  // Last active member from here on.
  if (org.type === 'platform') {
    throw forbidden('This is the only platform admin account, so it cannot be deleted.');
  }

  const [{ deals }] = (await db
    .select({ deals: count() })
    .from(procurements)
    .where(or(eq(procurements.buyerOrgId, org.id), eq(procurements.supplierOrgId, org.id)))) as [{ deals: number }];

  if (deals === 0) {
    // Cascades to its users, listings, requests, quotations, matches and notifications.
    await db.transaction(async (tx) => {
      await tx.delete(organizations).where(eq(organizations.id, org.id));
      await recordAudit(tx, {
        actorUserId: null,
        actorOrgId: null,
        action: 'organization.deleted',
        entityType: 'organization',
        entityId: org.id,
        summary: `${org.name} was deleted by its last member`,
      });
    });
    return { kind: 'organization_deleted' };
  }

  // Deleting the organization would also delete the other side's procurement records, so close it instead:
  // nothing stays listed or open, it disappears from the network, and no one can sign in to it.
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(inventoryItems).where(eq(inventoryItems.organizationId, org.id));
    await tx
      .update(partRequests)
      .set({ status: 'cancelled', updatedAt: now })
      .where(and(eq(partRequests.organizationId, org.id), inArray(partRequests.status, [...OPEN_REQUEST_STATUSES])));
    await tx
      .update(quotations)
      .set({ status: 'withdrawn', updatedAt: now })
      .where(and(eq(quotations.supplierOrgId, org.id), eq(quotations.status, 'submitted')));
    await tx.update(organizations).set({ suspendedAt: now, updatedAt: now }).where(eq(organizations.id, org.id));
    await tx.delete(users).where(eq(users.organizationId, org.id));
    await recordAudit(tx, {
      actorUserId: null,
      actorOrgId: org.id,
      action: 'organization.closed',
      entityType: 'organization',
      entityId: org.id,
      summary: `${org.name} was closed by its last member (kept for ${deals} deal record${deals === 1 ? '' : 's'})`,
    });
  });
  return { kind: 'organization_closed' };
}
