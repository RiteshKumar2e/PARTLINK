import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { organizations, sessions, users, type OrgType } from '../db/schema.js';
import { forbidden, unauthenticated } from '../lib/errors.js';
import { hashToken } from '../lib/ids.js';
import { can, type Permission } from '../modules/permissions.js';

export const SESSION_COOKIE = 'pl_session';

/** Resolves the session cookie (if any) into req.auth. Never throws for anonymous requests. */
export async function loadSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20) return next();
  const sessionId = hashToken(token);
  const rows = await db
    .select({ user: users, org: organizations })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (row && !row.user.disabledAt) req.auth = { user: row.user, org: row.org, sessionId };
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw unauthenticated();
  if (req.auth.org.suspendedAt && req.auth.org.type !== 'platform') {
    throw forbidden('This organization is suspended. Contact PARTLINK support.');
  }
  next();
}

/** Requires the caller's organization type to hold a permission (server-side RBAC). */
export const requirePermission =
  (permission: Permission) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) throw unauthenticated();
    if (!can(req.auth.org.type, permission)) throw forbidden();
    next();
  };

export const requireOrgType =
  (...types: OrgType[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) throw unauthenticated();
    if (!types.includes(req.auth.org.type)) throw forbidden();
    next();
  };

/** Only organization admins may change organization-level settings. */
export function requireOrgAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw unauthenticated();
  if (req.auth.user.memberRole !== 'admin') throw forbidden('Only organization administrators can do this.');
  next();
}

export function auth(req: Request): NonNullable<Request['auth']> {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

/**
 * A business account is locked until its email is verified and PARTLINK has verified the organization.
 * While locked, only the overview, notifications and settings are available.
 */
export function isAccessLocked(user: { emailVerifiedAt: Date | null }, org: { type: OrgType; verificationStatus: string }): boolean {
  return org.type !== 'platform' && (!user.emailVerifiedAt || org.verificationStatus !== 'verified');
}

/** Blocks signed-in users of a locked account. Anonymous requests pass through to the route's own auth check. */
export function requireVerifiedAccess(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth && isAccessLocked(req.auth.user, req.auth.org)) {
    throw forbidden(
      req.auth.user.emailVerifiedAt
        ? 'Your business is being verified by PARTLINK. This section opens once verification is complete.'
        : 'Verify your email address to continue.',
    );
  }
  next();
}

/** Business actions with consequences for other organizations require a verified email. */
export function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) throw unauthenticated();
  if (!req.auth.user.emailVerifiedAt) throw forbidden('Verify your email address before creating requests or quotations.');
  next();
}
