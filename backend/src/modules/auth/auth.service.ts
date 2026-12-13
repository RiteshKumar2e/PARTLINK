import bcrypt from 'bcryptjs';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { authTokens, organizations, sessions, users, type Organization, type User } from '../../db/schema.js';
import { env, isProd, isTest } from '../../config/env.js';
import { AppError, badRequest, conflict, unauthenticated } from '../../lib/errors.js';
import { hashToken, newId, newToken } from '../../lib/ids.js';
import { addDays } from '../../lib/time.js';
import { emailIsDelivered, sendEmailNow } from '../notifications/channels.js';
import { renderEmail } from '../notifications/email-template.js';
import { recordAudit } from '../audit/audit.service.js';
import { permissionsFor } from '../permissions.js';
import type { z } from 'zod';
import type { registerSchema } from './auth.schemas.js';

// Cost 10 (the OWASP minimum) verifies in about 0.15 s with bcryptjs; cost 12 took about 0.75 s and
// dominated sign-in time. Older cost-12 hashes are rewritten at cost 10 on the next successful sign-in.
const BCRYPT_COST = isTest ? 4 : 10;
// Used to keep login timing constant when the email does not exist. A constant cost-10 hash of a random
// string, so module load (and every serverless cold start) does not pay for hashing one.
const DUMMY_HASH = '$2b$10$MKq0837F/fikpmTIn075/e20QtYlm49/vEODXmG52XfWd.WBiV3n6';

export const hashPassword = (pw: string) => bcrypt.hash(pw, BCRYPT_COST);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

/** In non-production with the log email driver, expose links so local testing works without SMTP. */
const exposeDevLinks = !isProd && env.EMAIL_DRIVER === 'log';

export interface SessionResult {
  token: string;
  expiresAt: Date;
}

export async function createSession(
  userId: string,
  meta: { ua?: string; ip?: string },
  rehashedPassword?: string,
): Promise<SessionResult> {
  const token = newToken();
  const expiresAt = addDays(new Date(), env.SESSION_TTL_DAYS);
  // One round trip to the database for both writes.
  await db.batch([
    db.insert(sessions).values({
      id: hashToken(token),
      userId,
      expiresAt,
      userAgent: meta.ua?.slice(0, 300) ?? null,
      ip: meta.ip ?? null,
    }),
    db
      .update(users)
      .set(rehashedPassword ? { lastLoginAt: new Date(), passwordHash: rehashedPassword } : { lastLoginAt: new Date() })
      .where(eq(users.id, userId)),
  ]);
  return { token, expiresAt };
}

export async function destroySession(sessionId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}

async function issueToken(userId: string, purpose: 'verify_email' | 'reset_password', hours: number): Promise<string> {
  const token = newToken();
  await db.insert(authTokens).values({
    id: newId(),
    userId,
    tokenHash: hashToken(token),
    purpose,
    expiresAt: new Date(Date.now() + hours * 3_600_000),
  });
  return token;
}

/** Thrown when an email the user asked for (resend, invite) could not be sent. */
const emailFailed = () =>
  new AppError(
    'INTERNAL',
    emailIsDelivered ? 'We could not send the email right now. Please try again in a minute.' : 'Email sending is not set up on the server yet.',
  );

export async function sendVerificationEmail(
  user: Pick<User, 'id' | 'email' | 'fullName'>,
  opts: { required?: boolean } = {},
): Promise<string | undefined> {
  const token = await issueToken(user.id, 'verify_email', 48);
  const url = `${env.APP_URL}/verify-email?token=${token}`;
  const sent = await sendEmailNow({
    to: user.email,
    subject: 'Verify your PARTLINK email address',
    ...renderEmail({
      preheader: 'Confirm your email to start creating requests and sending quotations.',
      heading: 'Confirm your email address',
      greeting: `Hello ${user.fullName},`,
      paragraphs: [
        'Thanks for joining PARTLINK. Confirm this is your email address to create spare-part requests, submit quotations and receive urgent alerts.',
      ],
      action: { label: 'Verify email address', url },
      note: 'This link expires in 48 hours. If you did not create a PARTLINK account, you can ignore this email.',
    }),
  });
  if (!sent && opts.required) throw emailFailed();
  return exposeDevLinks ? url : undefined;
}

export async function sendPasswordSetupEmail(
  user: Pick<User, 'id' | 'email' | 'fullName'>,
  reason: 'reset' | 'invite',
  opts: { required?: boolean } = {},
): Promise<string | undefined> {
  const token = await issueToken(user.id, 'reset_password', reason === 'invite' ? 72 : 1);
  const url = `${env.APP_URL}/reset-password?token=${token}`;
  const sent = await sendEmailNow({
    to: user.email,
    subject: reason === 'invite' ? 'You have been invited to PARTLINK' : 'Reset your PARTLINK password',
    ...renderEmail(
      reason === 'invite'
        ? {
            preheader: 'Your team added you to PARTLINK. Set a password to sign in.',
            heading: 'You have been invited to PARTLINK',
            greeting: `Hello ${user.fullName},`,
            paragraphs: ['A colleague added you to their organization on PARTLINK, the network for finding industrial spare parts fast. Set a password to activate your account.'],
            action: { label: 'Set your password', url },
            note: 'This link expires in 72 hours.',
          }
        : {
            preheader: 'Use this link within 1 hour to choose a new password.',
            heading: 'Reset your password',
            greeting: `Hello ${user.fullName},`,
            paragraphs: ['We received a request to reset the password for your PARTLINK account.'],
            action: { label: 'Choose a new password', url },
            note: 'This link expires in 1 hour. If you did not ask for a reset, ignore this email: your password stays the same.',
          },
    ),
  });
  if (!sent && opts.required) throw emailFailed();
  return exposeDevLinks ? url : undefined;
}

export async function register(input: z.output<typeof registerSchema>) {
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
  if (existing.length) throw conflict('An account with this email already exists.');

  const orgId = newId();
  const userId = newId();
  const passwordHash = await hashPassword(input.password);
  // Invitation link from a neighbouring business: remember who brought this one onto PARTLINK.
  const referrer = input.referralCode
    ? await db.query.organizations.findFirst({ where: eq(organizations.id, input.referralCode), columns: { id: true, type: true } })
    : undefined;

  await db.transaction(async (tx) => {
    await tx.insert(organizations).values({
      id: orgId,
      name: input.organizationName,
      type: input.organizationType,
      verificationStatus: 'pending',
      contactEmail: input.email,
      phone: input.phone ?? null,
      addressLine: input.addressLine ?? null,
      city: input.city,
      region: input.region ?? null,
      country: input.country,
      postalCode: input.postalCode ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      industrialArea: input.industrialArea ?? null,
      referredByOrgId: referrer?.id ?? null,
    });
    await tx.insert(users).values({
      id: userId,
      organizationId: orgId,
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      jobTitle: input.jobTitle ?? null,
      memberRole: 'admin',
    });
    await recordAudit(tx, {
      actorUserId: userId,
      actorOrgId: orgId,
      action: 'organization.registered',
      entityType: 'organization',
      entityId: orgId,
      summary: `${input.organizationName} registered as ${input.organizationType.replace('_', ' ')}`,
    });
  });

  const devVerificationUrl = await sendVerificationEmail({ id: userId, email: input.email, fullName: input.fullName });
  return { userId, devVerificationUrl };
}

export interface LoginResult {
  user: User;
  org: Organization;
  /** A cost-10 hash to store when the saved one uses a higher cost; written together with the session. */
  rehashedPassword?: string;
}

export async function login(email: string, password: string): Promise<LoginResult> {
  // User and organization in one query.
  const rows = await db
    .select({ user: users, org: organizations })
    .from(users)
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(users.email, email))
    .limit(1);
  const row = rows[0];
  const valid = await verifyPassword(password, row?.user.passwordHash ?? DUMMY_HASH);
  if (!row || !valid) throw unauthenticated('Email or password is incorrect.');
  if (row.user.disabledAt) throw unauthenticated('This account has been disabled.');
  const rehashedPassword =
    bcrypt.getRounds(row.user.passwordHash) > BCRYPT_COST ? await hashPassword(password) : undefined;
  return { user: row.user, org: row.org, rehashedPassword };
}

async function consumeToken(token: string, purpose: 'verify_email' | 'reset_password') {
  const rows = await db
    .select()
    .from(authTokens)
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(token)),
        eq(authTokens.purpose, purpose),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) throw badRequest('This link is invalid or has expired.');
  // Conditional update makes token use single-shot even under concurrent requests.
  const res = await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.id, row.id), isNull(authTokens.usedAt)));
  if (res.rowsAffected !== 1) throw badRequest('This link has already been used.');
  return row;
}

export async function verifyEmail(token: string): Promise<void> {
  const row = await consumeToken(token, 'verify_email');
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, row.userId));
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const row = await consumeToken(token, 'reset_password');
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    // Setting a password through an emailed link also proves email ownership.
    await tx
      .update(users)
      .set({ passwordHash, emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, row.userId));
    await tx.delete(sessions).where(eq(sessions.userId, row.userId));
  });
}

export async function changePassword(user: User, current: string, next: string, keepSessionId: string): Promise<void> {
  if (!(await verifyPassword(current, user.passwordHash))) throw badRequest('Current password is incorrect.');
  const passwordHash = await hashPassword(next);
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, user.id));
  const all = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, user.id));
  for (const s of all) if (s.id !== keepSessionId) await destroySession(s.id);
}

export function serializeMe(user: User, org: Organization) {
  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      jobTitle: user.jobTitle,
      memberRole: user.memberRole,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    organization: {
      id: org.id,
      name: org.name,
      type: org.type,
      verificationStatus: org.verificationStatus,
      verificationNote: org.verificationNote,
      industrialArea: org.industrialArea,
      city: org.city,
      country: org.country,
      latitude: org.latitude,
      longitude: org.longitude,
      isDemo: org.isDemo,
      suspended: Boolean(org.suspendedAt),
    },
    permissions: permissionsFor(org.type),
  };
}
