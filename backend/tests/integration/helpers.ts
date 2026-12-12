import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../../src/app.js';
import { runMigrations } from '../../src/db/migrate.js';
import { db } from '../../src/db/client.js';
import { organizations, users } from '../../src/db/schema.js';
import { hashPassword } from '../../src/modules/auth/auth.service.js';
import { newId } from '../../src/lib/ids.js';
import { randomUUID } from 'node:crypto';

export const app = createApp();
export const CLIENT = { 'X-PartLink-Client': 'web' };
/** Random per-run passwords: no credential-shaped literals in the repository (and none worth reusing). */
export const testPassword = (): string => `Pw-${randomUUID()}`;
export const PASSWORD = testPassword();

let migrated = false;
export async function setupDb(): Promise<void> {
  if (!migrated) {
    await runMigrations();
    migrated = true;
  }
}

export type Agent = InstanceType<typeof TestAgent>;

/** Agent that always sends the CSRF client header and keeps cookies. */
export function agent(): Agent {
  return request.agent(app).set(CLIENT) as unknown as Agent;
}

let counter = 0;
const createdOrgIds: string[] = [];

export const trackOrg = (id: string) => createdOrgIds.push(id);
export const uniqueEmail = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}@example.test`;

/** Deletes every organization this test file created (cascades to its records). */
export async function cleanupCreatedOrgs(): Promise<void> {
  if (createdOrgIds.length === 0) return;
  await db.delete(organizations).where(inArray(organizations.id, createdOrgIds));
  createdOrgIds.length = 0;
}

export interface RegisteredOrg {
  agent: Agent;
  email: string;
  orgId: string;
  userId: string;
}

export async function registerOrg(
  type: 'factory' | 'supplier' | 'repair_shop',
  opts: { name?: string; lat?: number; lng?: number; verifyEmail?: boolean } = {},
): Promise<RegisteredOrg> {
  counter++;
  const a = agent();
  const email = `user${counter}-${randomUUID().slice(0, 8)}@example.test`;
  const res = await a.post('/api/auth/register').send({
    organizationName: opts.name ?? `Test ${type} ${counter}`,
    organizationType: type,
    fullName: `Tester ${counter}`,
    email,
    password: PASSWORD,
    city: 'Pune',
    country: 'India',
    latitude: opts.lat ?? 18.52,
    longitude: opts.lng ?? 73.85,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  if (opts.verifyEmail !== false) {
    const token = new URL(res.body.data.devVerificationUrl as string).searchParams.get('token');
    const v = await a.post('/api/auth/verify-email').send({ token });
    if (v.status !== 204) throw new Error(`verify failed: ${v.status}`);
  }
  createdOrgIds.push(res.body.data.organization.id);
  return { agent: a, email, orgId: res.body.data.organization.id, userId: res.body.data.user.id };
}

export async function createPlatformAdmin(): Promise<Agent> {
  const orgId = newId();
  const email = `admin-${Date.now()}@example.test`;
  await db.insert(organizations).values({ id: orgId, name: 'Platform (test)', type: 'platform', verificationStatus: 'verified' });
  createdOrgIds.push(orgId);
  await db.insert(users).values({
    id: newId(),
    organizationId: orgId,
    email,
    passwordHash: await hashPassword(PASSWORD),
    fullName: 'Admin',
    memberRole: 'admin',
    emailVerifiedAt: new Date(),
  });
  const a = agent();
  const res = await a.post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error('admin login failed');
  return a;
}

export async function setVerified(orgId: string): Promise<void> {
  await db.update(organizations).set({ verificationStatus: 'verified' }).where(eq(organizations.id, orgId));
}

export const bearingSpecs = (seal = '2RS') => [
  { label: 'Bore diameter', value: '25', unit: 'mm' },
  { label: 'Outer diameter', value: '52', unit: 'mm' },
  { label: 'Width', value: '15', unit: 'mm' },
  { label: 'Seal type', value: seal },
];

export function itemPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Deep groove ball bearing',
    manufacturer: 'SKF',
    partNumber: '6205-2RS1',
    category: 'bearings',
    condition: 'new',
    quantityAvailable: 10,
    price: 450,
    currency: 'INR',
    specs: bearingSpecs(),
    confirmStock: true,
    ...overrides,
  };
}

export const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
