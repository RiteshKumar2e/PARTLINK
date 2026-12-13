import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, type DbOrTx } from '../../db/client.js';
import { notifications, organizations, users } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';
import { env } from '../../config/env.js';
import { deliverEmail, deliverText, textChannel } from './channels.js';
import { renderEmail } from './email-template.js';

export type NotificationType =
  | 'request.matched'
  | 'request.status'
  | 'quotation.received'
  | 'quotation.accepted'
  | 'quotation.rejected'
  | 'procurement.status'
  | 'stock.reserved'
  | 'org.verification';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /** Also send an email to verified members. */
  email?: boolean;
  /** Also send a WhatsApp/SMS alert to the organization's phone (urgent requests only; needs Twilio). */
  sms?: boolean;
}

/** Fans a notification out to every active member of the given organizations. */
export async function notifyOrgs(conn: DbOrTx, orgIds: string[], input: NotifyInput): Promise<void> {
  const unique = [...new Set(orgIds)];
  if (unique.length === 0) return;
  const members = await conn
    .select({ id: users.id, orgId: users.organizationId, email: users.email, verified: users.emailVerifiedAt })
    .from(users)
    .where(and(inArray(users.organizationId, unique), isNull(users.disabledAt)));
  if (members.length === 0) return;
  await conn.insert(notifications).values(
    members.map((m) => ({
      id: newId(),
      userId: m.id,
      organizationId: m.orgId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
    })),
  );
  if (input.email) {
    for (const m of members) {
      if (!m.verified) continue;
      deliverEmail({
        to: m.email,
        subject: `PARTLINK · ${input.title}`,
        ...renderEmail({
          preheader: input.body ?? input.title,
          heading: input.title,
          paragraphs: input.body ? [input.body] : [],
          action: { label: 'Open in PARTLINK', url: input.link ? env.APP_URL + input.link : env.APP_URL },
          note: 'You receive these emails for urgent activity involving your organization.',
        }),
      });
    }
  }
  if (input.sms && textChannel.enabled) {
    const phones = await conn.select({ phone: organizations.phone }).from(organizations).where(inArray(organizations.id, unique));
    const text = `PARTLINK: ${input.title}${input.body ? `. ${input.body}` : ''}${input.link ? ` ${env.APP_URL}${input.link}` : ''}`;
    for (const { phone } of phones) if (phone) deliverText(phone, text);
  }
}

export async function listNotifications(userId: string, unreadOnly: boolean, limit: number) {
  const where = unreadOnly
    ? and(eq(notifications.userId, userId), isNull(notifications.readAt))
    : eq(notifications.userId, userId);
  const [items, unread] = await Promise.all([
    db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(limit),
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);
  return { items, unreadCount: unread[0]?.n ?? 0 };
}

export async function markRead(userId: string, ids: string[] | 'all'): Promise<void> {
  const where =
    ids === 'all'
      ? and(eq(notifications.userId, userId), isNull(notifications.readAt))
      : and(eq(notifications.userId, userId), inArray(notifications.id, ids));
  await db.update(notifications).set({ readAt: new Date() }).where(where);
}
