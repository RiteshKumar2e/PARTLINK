import { Router, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { organizations, users } from '../../db/schema.js';
import { env } from '../../config/env.js';
import { SESSION_COOKIE, auth, requireAuth } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { ok, noContent } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { AppError, badRequest } from '../../lib/errors.js';
import { changePasswordSchema, emailSchema, loginSchema, registerSchema, resetSchema, tokenSchema } from './auth.schemas.js';
import * as svc from './auth.service.js';
import { deleteAccount } from './delete-account.js';
import { z } from 'zod';
import { honeypot } from '../../middleware/honeypot.js';

export const authRouter = Router();

function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

authRouter.post('/register', authLimiter, honeypot(), async (req, res) => {
  const input = parse(registerSchema, req.body);
  const { userId, devVerificationUrl } = await svc.register(input);
  const session = await svc.createSession(userId, { ua: req.get('user-agent'), ip: req.ip });
  setSessionCookie(res, session.token, session.expiresAt);
  const { user, org } = await loadOrg(userId);
  ok(res, { ...svc.serializeMe(user, org), devVerificationUrl }, 201);
});

async function loadOrg(userId: string) {
  const [row] = await db
    .select({ user: users, org: organizations })
    .from(users)
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw badRequest('User not found.');
  return row;
}

authRouter.post('/login', authLimiter, async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  let result: svc.LoginResult;
  try {
    result = await svc.login(email, password);
  } catch (err) {
    // A wrong email or password is an expected outcome, not a failed request: answer 200 with the error
    // in the body so browsers do not log a red 401 in the console. The client still treats it as an error.
    if (err instanceof AppError && err.code === 'UNAUTHENTICATED') {
      res.json({ error: { code: 'INVALID_CREDENTIALS', message: err.message, status: 401 } });
      return;
    }
    throw err;
  }
  const { user, org, rehashedPassword } = result;
  const session = await svc.createSession(user.id, { ua: req.get('user-agent'), ip: req.ip }, rehashedPassword);
  setSessionCookie(res, session.token, session.expiresAt);
  ok(res, svc.serializeMe(user, org));
});

authRouter.post('/logout', async (req, res) => {
  if (req.auth) await svc.destroySession(req.auth.sessionId);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  noContent(res);
});

// Anonymous visitors get 200 with null (not 401): checking whether anyone is signed in is not an error,
// and a 401 here would show up as a red console error on every public page.
authRouter.get('/me', (req, res, next) => (req.auth ? requireAuth(req, res, next) : ok(res, null)), (req, res) => {
  const { user, org } = auth(req);
  ok(res, svc.serializeMe(user, org));
});

authRouter.post('/verify-email', authLimiter, async (req, res) => {
  const { token } = parse(tokenSchema, req.body);
  await svc.verifyEmail(token);
  noContent(res);
});

authRouter.post('/resend-verification', authLimiter, requireAuth, async (req, res) => {
  const { user } = auth(req);
  if (user.emailVerifiedAt) throw badRequest('Your email address is already verified.');
  const devVerificationUrl = await svc.sendVerificationEmail(user, { required: true });
  ok(res, { sent: true, devVerificationUrl });
});

authRouter.post('/forgot-password', authLimiter, honeypot((res) => ok(res, { sent: true })), async (req, res) => {
  const { email } = parse(z.object({ email: emailSchema }), req.body);
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  // Always respond identically so the endpoint cannot be used to enumerate accounts.
  const devResetUrl = user && !user.disabledAt ? await svc.sendPasswordSetupEmail(user, 'reset') : undefined;
  ok(res, { sent: true, devResetUrl });
});

authRouter.post('/reset-password', authLimiter, async (req, res) => {
  const { token, password } = parse(resetSchema, req.body);
  await svc.resetPassword(token, password);
  noContent(res);
});

/** Permanently deletes the signed-in account (any role). Asks for the password again. */
authRouter.post('/delete-account', authLimiter, requireAuth, async (req, res) => {
  const { password } = parse(z.object({ password: z.string().min(1, 'Enter your password.').max(200) }), req.body);
  const a = auth(req);
  const outcome = await deleteAccount(a.user, a.org, password);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  ok(res, outcome);
});

authRouter.post('/change-password', authLimiter, requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
  const a = auth(req);
  await svc.changePassword(a.user, currentPassword, newPassword, a.sessionId);
  noContent(res);
});
