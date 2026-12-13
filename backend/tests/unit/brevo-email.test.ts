import { afterAll, describe, expect, it, vi } from 'vitest';

describe('Brevo email channel', () => {
  afterAll(() => vi.unstubAllGlobals());

  it('sends through the Brevo API with the parsed sender', async () => {
    process.env.BREVO_API_KEY = '"test-key"'; // quotes pasted from a .env file are tolerated
    process.env.EMAIL_FROM = 'PARTLINK Alerts <alerts@example.com>';
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: '<m1@brevo>' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();
    const ch = await import('../../src/modules/notifications/channels.js');

    expect(ch.emailHealth).toEqual({ driver: 'brevo' });
    await expect(ch.sendEmailNow({ to: 'buyer@example.com', subject: 'Verify', text: 'Hi', html: '<p>Hi</p>' })).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('test-key');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'PARTLINK Alerts', email: 'alerts@example.com' },
      to: [{ email: 'buyer@example.com' }],
      subject: 'Verify',
      textContent: 'Hi',
      htmlContent: '<p>Hi</p>',
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Sender not valid' }), { status: 400 }));
    await expect(ch.sendEmailNow({ to: 'x@example.com', subject: 's', text: 't' })).resolves.toBe(false);
  });

  it('falls back to logging and names what is missing', async () => {
    process.env.BREVO_API_KEY = '';
    process.env.EMAIL_FROM = 'PARTLINK <no-reply@partlink.local>';
    vi.resetModules();
    const ch = await import('../../src/modules/notifications/channels.js');
    expect(ch.emailHealth).toEqual({ driver: 'log', missing: ['BREVO_API_KEY', 'EMAIL_FROM'] });
  });
});
