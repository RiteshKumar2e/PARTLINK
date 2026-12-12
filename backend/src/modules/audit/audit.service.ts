import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import { auditLogs, organizations } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorOrgId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary?: string;
  metadata?: Record<string, unknown>;
}

export async function recordAudit(conn: DbOrTx, input: AuditInput): Promise<void> {
  await conn.insert(auditLogs).values({
    id: newId(),
    actorUserId: input.actorUserId ?? null,
    actorOrgId: input.actorOrgId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary ?? null,
    metadata: input.metadata ?? null,
  });
}

/** Timeline entries for one or more entities, oldest first, with actor organization names. */
export async function entityHistory(entities: { type: string; id: string }[]) {
  if (entities.length === 0) return [];
  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      summary: auditLogs.summary,
      actorOrgId: auditLogs.actorOrgId,
      actorOrgName: organizations.name,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(organizations, eq(organizations.id, auditLogs.actorOrgId))
    .where(
      inArray(
        auditLogs.entityId,
        entities.map((e) => e.id),
      ),
    )
    .orderBy(auditLogs.createdAt);
  const allowed = new Set(entities.map((e) => `${e.type}:${e.id}`));
  return rows.filter((r) => allowed.has(`${r.entityType}:${r.entityId}`));
}

export async function recentAudit(limit = 50, entityType?: string) {
  return db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      summary: auditLogs.summary,
      actorOrgName: organizations.name,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(organizations, eq(organizations.id, auditLogs.actorOrgId))
    .where(entityType ? and(eq(auditLogs.entityType, entityType)) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}
