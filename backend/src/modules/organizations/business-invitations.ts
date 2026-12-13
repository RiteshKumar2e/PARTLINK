import { Router } from 'express';
import { and, count, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { auditLogs, organizations, users } from '../../db/schema.js';
import { env } from '../../config/env.js';
import { auth, requireVerifiedAccess } from '../../middleware/auth.js';
import { AppError, conflict } from '../../lib/errors.js';
import { ok } from '../../lib/http.js';
import { optionalText, parse } from '../../lib/validate.js';
import { recordAudit } from '../audit/audit.service.js';
import { emailSchema } from '../auth/auth.schemas.js';
import { sendEmailNow } from '../notifications/channels.js';
import { renderEmail } from '../notifications/email-template.js';

/**
 * "Invite a neighbouring business": how PARTLINK grows from a handful of factories in one industrial
 * area. A business shares its invitation link or has PARTLINK email it; sign-ups through the link are
 * credited to it and placed in the same industrial area.
 */
export const businessInvitationsRouter = Router();

const ACTION = 'organization.business_invited';
const DAILY_LIMIT = 25;

const inviteLink = (org: { id: string; industrialArea: string | null }) => {
  const q = new URLSearchParams({ ref: org.id });
  if (org.industrialArea) q.set('area', org.industrialArea);
  return `${env.APP_URL}/register?${q.toString()}`;
};

businessInvitationsRouter.get('/', async (req, res) => {
  const { org } = auth(req);
  const since = new Date(Date.now() - 86_400_000);
  const [joined, sent] = await Promise.all([
    db
      .select({ id: organizations.id, name: organizations.name, type: organizations.type, city: organizations.city, createdAt: organizations.createdAt })
      .from(organizations)
      .where(eq(organizations.referredByOrgId, org.id))
      .orderBy(desc(organizations.createdAt)),
    db
      .select({ n: count() })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, ACTION), eq(auditLogs.actorOrgId, org.id), gt(auditLogs.createdAt, since))),
  ]);
  ok(res, { link: inviteLink(org), industrialArea: org.industrialArea, joined, sentToday: sent[0]?.n ?? 0, dailyLimit: DAILY_LIMIT });
});

const inviteSchema = z.object({
  email: emailSchema,
  businessName: optionalText(160),
  message: optionalText(500),
});

businessInvitationsRouter.post('/', requireVerifiedAccess, async (req, res) => {
  const input = parse(inviteSchema, req.body);
  const { user, org } = auth(req);

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
  if (existing.length) throw conflict('This email already has a PARTLINK account.');

  const since = new Date(Date.now() - 86_400_000);
  const [sent] = await db
    .select({ n: count() })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, ACTION), eq(auditLogs.actorOrgId, org.id), gt(auditLogs.createdAt, since)));
  if ((sent?.n ?? 0) >= DAILY_LIMIT) throw new AppError('RATE_LIMITED', `You can send up to ${DAILY_LIMIT} invitations a day. Share your invitation link instead.`);

  const area = org.industrialArea ? ` in ${org.industrialArea}` : org.city ? ` in ${org.city}` : '';
  const link = inviteLink(org);
  const delivered = await sendEmailNow({
    to: input.email,
    subject: `${org.name} invited you to PARTLINK`,
    ...renderEmail({
      preheader: `Spare parts held by businesses${area}, findable in minutes.`,
      heading: `${org.name} invited you to PARTLINK`,
      greeting: input.businessName ? `Hello ${input.businessName},` : 'Hello,',
      paragraphs: [
        `${user.fullName} at ${org.name}${area} uses PARTLINK to find spare parts nearby when a production line stops, and would like your business on it too.`,
        ...(input.message ? [`“${input.message}”`] : []),
        'Factories, dealers and repair shops list the parts they hold; when a nearby line needs one, the right business is alerted at once. Joining is free.',
      ],
      action: { label: 'Join PARTLINK', url: link },
      note: `You received this because ${org.name} entered your email address on PARTLINK. If you are not interested, ignore this email.`,
    }),
  });
  if (!delivered) throw new AppError('INTERNAL', 'The invitation email could not be sent right now. Share your invitation link instead.');

  await recordAudit(db, {
    actorUserId: user.id,
    actorOrgId: org.id,
    action: ACTION,
    entityType: 'organization',
    entityId: org.id,
    summary: `Invited ${input.businessName ?? 'a business'} to PARTLINK`,
  });
  ok(res, { sent: true });
});
