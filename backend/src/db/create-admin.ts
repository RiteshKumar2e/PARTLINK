/**
 * Creates (or updates) the platform administrator account. The credentials come from the environment,
 * never from code:
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='…' npm run admin:create
 *
 * On first run it creates the "PARTLINK Operations" platform organization and an admin user in it.
 * Re-running with an existing admin email resets that account's password (and re-enables it).
 * An email that already belongs to a factory, supplier or repair shop account is refused.
 */
import { eq } from 'drizzle-orm';
import { client, db } from './client.js';
import { runMigrations } from './migrate.js';
import { organizations, sessions, users } from './schema.js';
import { newId } from '../lib/ids.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { emailSchema, passwordSchema } from '../modules/auth/auth.schemas.js';

const ORG_NAME = 'PARTLINK Operations';

function fail(message: string): never {
  console.error(`admin:create - ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const email = emailSchema.safeParse(process.env.ADMIN_EMAIL ?? '');
  if (!email.success) fail('Set ADMIN_EMAIL to a valid email address.');
  const password = passwordSchema.safeParse(process.env.ADMIN_PASSWORD ?? '');
  if (!password.success) fail(`ADMIN_PASSWORD: ${password.error.issues[0]?.message ?? 'invalid password.'}`);
  const fullName = process.env.ADMIN_NAME?.trim() || 'Platform Administrator';

  await runMigrations();
  const passwordHash = await hashPassword(password.data);

  const existing = await db
    .select({ id: users.id, orgType: organizations.type })
    .from(users)
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(users.email, email.data))
    .get();

  if (existing) {
    if (existing.orgType !== 'platform') fail(`${email.data} already belongs to a ${existing.orgType} account. Use another email.`);
    await db
      .update(users)
      .set({ passwordHash, memberRole: 'admin', disabledAt: null, emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, existing.id));
    await db.delete(sessions).where(eq(sessions.userId, existing.id));
    console.log(`Admin password updated for ${email.data}. Existing sessions were signed out.`);
    return;
  }

  let org = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.name, ORG_NAME)).get();
  if (!org) {
    org = { id: newId() };
    await db.insert(organizations).values({
      id: org.id,
      name: ORG_NAME,
      type: 'platform',
      verificationStatus: 'verified',
      description: 'PARTLINK platform administration.',
      contactEmail: email.data,
      country: 'India',
      isDemo: false,
    });
  }

  await db.insert(users).values({
    id: newId(),
    organizationId: org.id,
    email: email.data,
    passwordHash,
    fullName,
    memberRole: 'admin',
    emailVerifiedAt: new Date(),
  });
  console.log(`Admin account created: ${email.data}. Sign in and open /app/admin.`);
}

main()
  .catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)))
  .finally(() => client.close());
