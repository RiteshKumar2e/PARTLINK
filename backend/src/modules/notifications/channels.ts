import { env, isProd } from '../../config/env.js';
import { logger } from '../../lib/logger.js';

export interface OutboundMessage {
  to: string;
  subject: string;
  text: string;
  /** Rich version (see email-template.ts); the text stays as the fallback. */
  html?: string;
}

export interface NotificationChannel {
  readonly name: 'email' | 'text';
  readonly enabled: boolean;
  /** Human-readable description of the channel state for the admin console. */
  readonly status: string;
  send(message: OutboundMessage): Promise<void>;
}

/** Values pasted into a hosting dashboard sometimes keep the quotes from a .env file; drop them. */
const clean = (v: string | undefined): string | undefined => {
  const t = v?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return t ? t : undefined;
};

/** "PARTLINK <alerts@example.com>" or a bare address → Brevo's { name, email } sender. */
function parseSender(raw: string | undefined): { name: string; email: string } | null {
  const v = clean(raw);
  if (!v) return null;
  const m = v.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const email = (m?.[2] ?? v).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith('.local')) return null;
  return { name: (m?.[1] ?? '').trim() || 'PARTLINK', email };
}

const brevo = {
  apiKey: clean(env.BREVO_API_KEY),
  sender: parseSender(env.EMAIL_FROM),
  get missing(): string[] {
    return [!this.apiKey && 'BREVO_API_KEY', !this.sender && 'EMAIL_FROM'].filter(Boolean) as string[];
  },
};

class LogEmailChannel implements NotificationChannel {
  readonly name = 'email' as const;
  readonly enabled = true;
  readonly status = `Not delivering: emails are only written to the server log (missing ${brevo.missing.join(', ')}).`;
  async send(m: OutboundMessage): Promise<void> {
    logger.info({ to: m.to, subject: m.subject, text: m.text }, '[email:log] outbound email');
  }
}

/** Brevo transactional email API: https://developers.brevo.com/reference/sendtransacemail */
class BrevoEmailChannel implements NotificationChannel {
  readonly name = 'email' as const;
  readonly enabled = true;
  readonly status = `Brevo, sending as ${brevo.sender!.email}`;
  async send(m: OutboundMessage): Promise<void> {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevo.apiKey!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: brevo.sender,
        to: [{ email: m.to }],
        subject: m.subject,
        textContent: m.text,
        ...(m.html ? { htmlContent: m.html } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const detail = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
      throw new Error(`Brevo ${res.status}: ${detail?.message ?? res.statusText}`);
    }
    const body = (await res.json().catch(() => null)) as { messageId?: string } | null;
    logger.info({ to: m.to, subject: m.subject, id: body?.messageId }, 'Email sent');
  }
}

/**
 * Normalizes a phone number to E.164. Indian numbers written without a country code
 * (10 digits, or with a leading 0) get +91. Returns null for anything that is not a usable number.
 */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.replace(/[^\d+]/g, '');
  if (s.startsWith('+')) return /^\+\d{8,15}$/.test(s) ? s : null;
  const d = s.replace(/^0+/, '');
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith('91')) return `+${d}`;
  return null;
}

const twilio = {
  sid: clean(env.TWILIO_ACCOUNT_SID),
  token: clean(env.TWILIO_AUTH_TOKEN),
  whatsappFrom: clean(env.TWILIO_WHATSAPP_FROM),
  smsFrom: clean(env.TWILIO_SMS_FROM),
};

/**
 * WhatsApp or SMS alerts for urgent requests, sent through Twilio's REST API. WhatsApp is used when a
 * WhatsApp sender is configured, SMS otherwise. Without Twilio credentials the channel is disabled and
 * alerts go by email only. Note: outside Twilio's sandbox, business-initiated WhatsApp messages need an
 * approved template, and SMS to Indian numbers needs DLT registration.
 */
class TextAlertChannel implements NotificationChannel {
  readonly name = 'text' as const;
  readonly enabled = Boolean(twilio.sid && twilio.token && (twilio.whatsappFrom || twilio.smsFrom));
  readonly via: 'whatsapp' | 'sms' | null = !this.enabled ? null : twilio.whatsappFrom ? 'whatsapp' : 'sms';
  readonly status = this.enabled
    ? `Twilio ${this.via === 'whatsapp' ? 'WhatsApp' : 'SMS'} from ${this.via === 'whatsapp' ? twilio.whatsappFrom : twilio.smsFrom}`
    : 'Not configured: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_WHATSAPP_FROM or TWILIO_SMS_FROM.';
  /** message.to is a phone number; the text (not the HTML) is sent. */
  async send(m: OutboundMessage): Promise<void> {
    if (!this.enabled) return;
    const to = toE164(m.to);
    if (!to) return;
    const wa = this.via === 'whatsapp';
    const body = new URLSearchParams({
      To: wa ? `whatsapp:${to}` : to,
      From: wa ? `whatsapp:${twilio.whatsappFrom}` : twilio.smsFrom!,
      Body: m.text.slice(0, 1500),
    });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilio.sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const detail = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(`Twilio ${res.status}: ${detail?.message ?? res.statusText}`);
    }
    logger.info({ to: to.slice(0, 5) + '…', via: this.via }, 'Text alert sent');
  }
}

function buildEmail(): NotificationChannel {
  // Brevo is used whenever its key and a sender are set; otherwise emails are only logged.
  return brevo.missing.length === 0 ? new BrevoEmailChannel() : new LogEmailChannel();
}

export const emailChannel = buildEmail();
export const textChannel = new TextAlertChannel();

/**
 * On Vercel a function is frozen once it has answered, which would drop an email still being sent.
 * Vercel exposes waitUntil on this request context (it is what @vercel/functions uses); elsewhere it is
 * absent and the promise simply runs on in the long-lived server process.
 */
function keepAlive(work: Promise<unknown>): void {
  const ctx = (globalThis as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined } | undefined>)[
    Symbol.for('@vercel/request-context')
  ];
  ctx?.get?.()?.waitUntil?.(work);
}

/** Fire-and-forget delivery: an email outage must never fail the business transaction. */
export function deliverEmail(message: OutboundMessage): void {
  const work = emailChannel.send(message).catch((err: unknown) =>
    logger.error({ to: message.to, subject: message.subject, err: err instanceof Error ? err.message : err }, 'Email delivery failed'),
  );
  keepAlive(work);
}

/** True when emails actually leave the server (Brevo), false when they are only written to the log. */
export const emailIsDelivered = emailChannel instanceof BrevoEmailChannel;
if (isProd && !emailIsDelivered) {
  logger.warn({ missing: brevo.missing }, 'Emails are NOT being delivered: set BREVO_API_KEY and EMAIL_FROM.');
}

/**
 * Sends now and waits for the mail server to accept the message. Used for sign-up, verification,
 * password reset and invitation emails, which the user is actively waiting for: the response is sent
 * only after the email is out, so a serverless instance cannot freeze before delivery.
 * Returns false when the email could not be delivered (never throws).
 */
export async function sendEmailNow(message: OutboundMessage): Promise<boolean> {
  try {
    await emailChannel.send(message);
    return emailIsDelivered || !isProd;
  } catch (err) {
    logger.error({ to: message.to, subject: message.subject, err: err instanceof Error ? err.message : err }, 'Email delivery failed');
    return false;
  }
}

/** Non-secret email setup summary for /api/health: the provider in use and the names of missing settings. */
export const emailHealth = {
  driver: emailIsDelivered ? 'brevo' : 'log',
  ...(emailIsDelivered ? {} : { missing: brevo.missing }),
};

/** Fire-and-forget WhatsApp/SMS alert; a failure is logged and never fails the business action. */
export function deliverText(phone: string, text: string): void {
  if (!textChannel.enabled) return;
  const work = textChannel.send({ to: phone, subject: '', text }).catch((err: unknown) =>
    logger.error({ err: err instanceof Error ? err.message : err }, 'Text alert failed'),
  );
  keepAlive(work);
}
