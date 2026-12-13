import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, agent, registerOrg, setupDb, PASSWORD, CLIENT, testPassword, trackOrg, uniqueEmail } from './helpers.js';

beforeAll(setupDb);

describe('authentication', () => {
  it('registers an organization with an admin user and starts a session', async () => {
    const a = agent();
    const email = uniqueEmail('Asha');
    const res = await a.post('/api/auth/register').send({
      organizationName: 'Acme Gears',
      organizationType: 'factory',
      fullName: 'Asha Rao',
      email,
      password: PASSWORD,
      city: 'Pune',
      country: 'India',
      latitude: 18.5,
      longitude: 73.8,
    });
    expect(res.status).toBe(201);
    trackOrg(res.body.data.organization.id);
    expect(res.body.data.user.email).toBe(email.toLowerCase());
    expect(res.body.data.user.memberRole).toBe('admin');
    expect(res.body.data.user.emailVerified).toBe(false);
    expect(res.body.data.organization.verificationStatus).toBe('pending');
    expect(res.body.data.permissions).toContain('requests.create');
    expect(res.headers['set-cookie']?.[0]).toMatch(/pl_session=.*HttpOnly/i);

    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.organization.name).toBe('Acme Gears');
  });

  it('rejects duplicate emails and weak passwords', async () => {
    const { email } = await registerOrg('supplier');
    const dup = await agent().post('/api/auth/register').send({
      organizationName: 'Dup', organizationType: 'supplier', fullName: 'Dup User', email, password: PASSWORD,
      city: 'Pune', country: 'India', latitude: 1, longitude: 1,
    });
    expect(dup.status).toBe(409);
    const weak = await agent().post('/api/auth/register').send({
      organizationName: 'Weak', organizationType: 'supplier', fullName: 'Weak User', email: uniqueEmail('weak'), password: 'short',
      city: 'Pune', country: 'India', latitude: 1, longitude: 1,
    });
    expect(weak.status).toBe(422);
    expect(weak.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('does not allow self-registration as a platform administrator', async () => {
    const res = await agent().post('/api/auth/register').send({
      organizationName: 'Sneaky', organizationType: 'platform', fullName: 'Sneaky', email: uniqueEmail('sneaky'), password: PASSWORD,
      city: 'Pune', country: 'India', latitude: 1, longitude: 1,
    });
    expect(res.status).toBe(422);
  });

  it('logs in, rejects wrong passwords uniformly, and logs out', async () => {
    const { email } = await registerOrg('factory');
    const wrong = testPassword();
    const bad = await agent().post('/api/auth/login').send({ email, password: wrong });
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    const unknown = await agent().post('/api/auth/login').send({ email: 'nobody@example.test', password: wrong });
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.error.message).toBe(bad.body.error.message);

    const a = agent();
    expect((await a.post('/api/auth/login').send({ email, password: PASSWORD })).status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(200);
    expect((await a.post('/api/auth/logout')).status).toBe(204);
    expect((await a.get('/api/auth/me')).body.data).toBeNull();
  });

  it('requires the client header on state-changing requests (CSRF defence)', async () => {
    const anyPassword = testPassword();
    const res = await request(app).post('/api/auth/login').send({ email: 'x@example.test', password: anyPassword });
    expect(res.status).toBe(403);
    const ok = await request(app).post('/api/auth/login').set(CLIENT).send({ email: 'x@example.test', password: anyPassword });
    expect(ok.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('verifies email with a single-use token', async () => {
    const a = agent();
    const res = await a.post('/api/auth/register').send({
      organizationName: 'Verify Co', organizationType: 'factory', fullName: 'Ver Ify', email: uniqueEmail('verify'), password: PASSWORD,
      city: 'Pune', country: 'India', latitude: 1, longitude: 1,
    });
    trackOrg(res.body.data.organization.id);
    const token = new URL(res.body.data.devVerificationUrl).searchParams.get('token');
    expect((await a.post('/api/auth/verify-email').send({ token })).status).toBe(204);
    expect((await a.post('/api/auth/verify-email').send({ token })).status).toBe(400);
    expect((await a.get('/api/auth/me')).body.data.user.emailVerified).toBe(true);
  });

  it('resets a password and revokes existing sessions', async () => {
    const { email, agent: a } = await registerOrg('supplier');
    const fp = await agent().post('/api/auth/forgot-password').send({ email });
    expect(fp.status).toBe(200);
    const token = new URL(fp.body.data.devResetUrl).searchParams.get('token');
    const newPassword = testPassword();
    expect((await agent().post('/api/auth/reset-password').send({ token, password: newPassword })).status).toBe(204);
    expect((await a.get('/api/auth/me')).body.data).toBeNull(); // old session revoked
    expect((await agent().post('/api/auth/login').send({ email, password: PASSWORD })).body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await agent().post('/api/auth/login').send({ email, password: newPassword })).status).toBe(200);
  });

  it('responds identically to forgot-password for unknown emails', async () => {
    const res = await agent().post('/api/auth/forgot-password').send({ email: 'ghost@example.test' });
    expect(res.status).toBe(200);
    expect(res.body.data.sent).toBe(true);
  });
});
