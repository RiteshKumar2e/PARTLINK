import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { auditLogs, organizations } from '../../db/schema.js';
import { env } from '../../config/env.js';
import { auth } from '../../middleware/auth.js';
import { AppError, badRequest } from '../../lib/errors.js';
import { ok } from '../../lib/http.js';
import { recordAudit } from '../audit/audit.service.js';
import { deliverEmail } from '../notifications/channels.js';
import { renderEmail } from '../notifications/email-template.js';
import { notifyOrgs } from '../notifications/notifications.service.js';

/**
 * Lets a business waiting for verification ask PARTLINK to review it. Each request emails and notifies the
 * platform administrators and confirms by email to the requester. Requests are spaced by a cooldown,
 * tracked in the audit log so it holds across serverless instances.
 */
export const verificationRequestRouter = Router();

const ACTION = 'organization.verification_requested';
export const VERIFICATION_REQUEST_COOLDOWN_MS = 10 * 60_000;

const TYPE_LABEL: Record<string, string> = {
  factory: 'Factory',
  supplier: 'Supplier / dealer',
  repair_shop: 'Repair shop',
};

async function lastRequestAt(orgId: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: auditLogs.createdAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, ACTION), eq(auditLogs.entityType, 'organization'), eq(auditLogs.entityId, orgId)))
    .orderBy(desc(auditLogs.createdAt))
    .limit(1);
  return row?.at ?? null;
}

function state(last: Date | null) {
  const next = last ? new Date(last.getTime() + VERIFICATION_REQUEST_COOLDOWN_MS) : null;
  return {
    lastRequestedAt: last?.toISOString() ?? null,
    nextAllowedAt: next && next.getTime() > Date.now() ? next.toISOString() : null,
  };
}

verificationRequestRouter.get('/', async (req, res) => {
  ok(res, state(await lastRequestAt(auth(req).org.id)));
});

verificationRequestRouter.post('/', async (req, res) => {
  const { user, org } = auth(req);
  if (org.type === 'platform' || org.verificationStatus === 'verified') throw badRequest('This business is already verified.');
  if (!user.emailVerifiedAt) throw badRequest('Verify your email address first.');

  const s = state(await lastRequestAt(org.id));
  if (s.nextAllowedAt) {
    const minutes = Math.max(1, Math.ceil((Date.parse(s.nextAllowedAt) - Date.now()) / 60_000));
    throw new AppError('RATE_LIMITED', `Request already sent. You can send it again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, s);
  }

  const platformOrgs = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.type, 'platform'));
  const place = [org.city, org.region].filter(Boolean).join(', ');
  const details = `${TYPE_LABEL[org.type] ?? org.type}${place ? ` in ${place}` : ''}. Requested by ${user.fullName} (${user.email}).`;

  await db.transaction(async (tx) => {
    // A rejected business that has corrected its details goes back into the review queue.
    if (org.verificationStatus !== 'pending') {
      await tx.update(organizations).set({ verificationStatus: 'pending', updatedAt: new Date() }).where(eq(organizations.id, org.id));
    }
    await recordAudit(tx, {
      actorUserId: user.id,
      actorOrgId: org.id,
      action: ACTION,
      entityType: 'organization',
      entityId: org.id,
      summary: `${org.name} asked for verification`,
    });
    await notifyOrgs(
      tx,
      platformOrgs.map((p) => p.id),
      {
        type: 'org.verification',
        title: `${org.name} is waiting for verification`,
        body: details,
        link: '/app/admin/organizations',
        email: true,
      },
    );
  });

  deliverEmail({
    to: user.email,
    subject: 'We received your verification request',
    ...renderEmail({
      preheader: `PARTLINK will review ${org.name} and email you when it is done.`,
      heading: 'Verification request received',
      greeting: `Hello ${user.fullName},`,
      paragraphs: [
        `Thanks. The PARTLINK team has been asked to review ${org.name}.`,
        'We will email you as soon as the review is complete. Meanwhile you can check that your business details are complete and correct.',
      ],
      action: { label: 'Review business details', url: `${env.APP_URL}/app/settings` },
      note: 'You received this email because someone at your business asked PARTLINK to verify it.',
    }),
  });

  ok(res, state(new Date()));
});
