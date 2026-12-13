import nodemailer, { type Transporter } from 'nodemailer';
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
  readonly name: 'email' | 'whatsapp';
  readonly enabled: boolean;
  /** Human-readable description of the channel state for the admin console. */
  readonly status: string;
  send(message: OutboundMessage): Promise<void>;
}

class LogEmailChannel implements NotificationChannel {
  readonly name = 'email' as const;
  readonly enabled = true;
  readonly status = 'Log driver: emails are written to the server log, not delivered.';
  async send(m: OutboundMessage): Promise<void> {
    logger.info({ to: m.to, subject: m.subject, text: m.text }, '[email:log] outbound email');
  }
}

class SmtpEmailChannel implements NotificationChannel {
  readonly name = 'email' as const;
  readonly enabled = true;
  readonly status = `SMTP via ${env.SMTP_HOST ?? 'unknown host'}`;
  private transporter: Transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  async send(m: OutboundMessage): Promise<void> {
    const info = await this.transporter.sendMail({ from: env.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html });
    logger.info({ to: m.to, subject: m.subject, id: info.messageId }, 'Email sent');
  }
}

/**
 * Integration boundary for WhatsApp Business. No provider adapter ships with PARTLINK;
 * the channel reports itself disabled rather than pretending to deliver messages.
 */
class WhatsAppChannel implements NotificationChannel {
  readonly name = 'whatsapp' as const;
  readonly enabled = false;
  readonly status = env.WHATSAPP_ENABLED
    ? 'WHATSAPP_ENABLED is set but no provider adapter is installed — messages are not sent.'
    : 'Not configured.';
  async send(): Promise<void> {
    /* intentionally a no-op until a provider adapter is implemented */
  }
}

function buildEmail(): NotificationChannel {
  if (env.EMAIL_DRIVER === 'smtp') {
    if (!env.SMTP_HOST) {
      logger.warn('EMAIL_DRIVER=smtp but SMTP_HOST is empty; falling back to log driver');
      return new LogEmailChannel();
    }
    return new SmtpEmailChannel();
  }
  return new LogEmailChannel();
}

export const emailChannel = buildEmail();
export const whatsappChannel = new WhatsAppChannel();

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

/** True when emails actually leave the server (SMTP), false when they are only written to the log. */
export const emailIsDelivered = emailChannel instanceof SmtpEmailChannel;
if (isProd && !emailIsDelivered) {
  logger.warn('Emails are NOT being delivered: set EMAIL_DRIVER=smtp and the SMTP_* variables.');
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
