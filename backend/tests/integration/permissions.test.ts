import { beforeAll, describe, expect, it } from 'vitest';
import { agent, createPlatformAdmin, inDays, itemPayload, registerOrg, setupDb, bearingSpecs } from './helpers.js';

beforeAll(setupDb);

const requestPayload = () => ({
  title: 'Need bearings',
  partName: 'Deep groove ball bearing',
  partNumber: '6205-2RS1',
  category: 'bearings',
  quantity: 2,
  urgency: 'high',
  requiredBy: inDays(3),
  acceptableConditions: ['new'],
  specs: bearingSpecs(),
});

describe('role-based access control', () => {
  it('rejects anonymous access to protected endpoints', async () => {
    for (const path of ['/api/inventory', '/api/requests', '/api/quotations', '/api/procurements', '/api/notifications', '/api/admin/overview']) {
      expect((await agent().get(path)).status, path).toBe(401);
    }
  });

  it('only factories can create requests', async () => {
    const supplier = await registerOrg('supplier');
    const repair = await registerOrg('repair_shop');
    expect((await supplier.agent.post('/api/requests').send(requestPayload())).status).toBe(403);
    expect((await repair.agent.post('/api/requests').send(requestPayload())).status).toBe(403);
    const factory = await registerOrg('factory');
    expect((await factory.agent.post('/api/requests').send(requestPayload())).status).toBe(201);
  });

  it('requires a verified email for requests', async () => {
    const factory = await registerOrg('factory', { verifyEmail: false });
    const res = await factory.agent.post('/api/requests').send(requestPayload());
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/verify your email/i);
  });

  it('restricts the admin console to platform administrators', async () => {
    const factory = await registerOrg('factory');
    expect((await factory.agent.get('/api/admin/overview')).status).toBe(403);
    const admin = await createPlatformAdmin();
    expect((await admin.get('/api/admin/overview')).status).toBe(200);
    expect((await admin.get('/api/inventory')).status).toBe(403);
  });

  it('lets only organization admins change organization settings', async () => {
    const factory = await registerOrg('factory');
    const invite = await factory.agent.post('/api/organizations/me/members').send({ fullName: 'Member One', email: `m-${Date.now()}@example.test` });
    expect(invite.status).toBe(201);
    const token = new URL(invite.body.data.devInviteUrl).searchParams.get('token');
    const member = agent();
    const pw = 'Member-pass-123';
    expect((await member.post('/api/auth/reset-password').send({ token, password: pw })).status).toBe(204);
    const me = await factory.agent.get('/api/organizations/me');
    const memberEmail = me.body.data.members.find((m: { memberRole: string }) => m.memberRole === 'member').email;
    expect((await member.post('/api/auth/login').send({ email: memberEmail, password: pw })).status).toBe(200);
    expect((await member.patch('/api/organizations/me').send({ name: 'Hijacked' })).status).toBe(403);
    expect((await factory.agent.patch('/api/organizations/me').send({ name: 'Renamed Works' })).status).toBe(200);
  });
});

describe('organization data isolation', () => {
  it('prevents access to another organization’s private inventory', async () => {
    const owner = await registerOrg('supplier');
    const other = await registerOrg('factory');
    const priv = await owner.agent.post('/api/inventory').send(itemPayload({ visibility: 'private' }));
    expect(priv.status).toBe(201);
    const pub = await owner.agent.post('/api/inventory').send(itemPayload({ partNumber: '6206-2RS1' }));

    expect((await other.agent.get(`/api/inventory/${priv.body.data.id}`)).status).toBe(404);
    expect((await other.agent.patch(`/api/inventory/${priv.body.data.id}`).send({ quantityAvailable: 0 })).status).toBe(404);
    expect((await other.agent.patch(`/api/inventory/${pub.body.data.id}`).send({ quantityAvailable: 0 })).status).toBe(404);
    expect((await other.agent.delete(`/api/inventory/${pub.body.data.id}`)).status).toBe(404);

    // Public network view hides private operational fields.
    const view = await other.agent.get(`/api/inventory/${pub.body.data.id}`);
    expect(view.status).toBe(200);
    expect(view.body.data.storageLocation).toBeUndefined();
    expect(view.body.data.quantityReserved).toBeUndefined();

    // Own list only contains own items.
    const list = await other.agent.get('/api/inventory');
    expect(list.body.data).toHaveLength(0);
  });
});
