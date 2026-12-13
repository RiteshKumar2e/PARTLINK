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

/** Values pasted into a hosting dashboard sometimes keep the quotes from a .env file; drop them. */
const clean = (v: string | undefined): string | undefined => {
  const t = v?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return t ? t : undefined;
};

const smtpUser = clean(env.SMTP_USER);
const smtp = {
  user: smtpUser,
  pass: clean(env.SMTP_PASS) ?? clean(env.SMTP_PASSWORD),
  // Gmail is what PARTLINK uses; its host can be inferred from the address.
  host: clean(env.SMTP_HOST) ?? (smtpUser && /@(gmail|googlemail)\.com$/i.test(smtpUser) ? 'smtp.gmail.com' : undefined),
  port: env.SMTP_PORT,
  // Gmail only sends as the signed-in account, so default the sender to it.
  from: clean(env.EMAIL_FROM && !env.EMAIL_FROM.includes('partlink.local') ? env.EMAIL_FROM : undefined) ?? (smtpUser ? `PARTLINK <${smtpUser}>` : env.EMAIL_FROM),
  get missing(): string[] {
    return [!this.host && 'SMTP_HOST', !this.user && 'SMTP_USER', !this.pass && 'SMTP_PASS'].filter(Boolean) as string[];
  },
};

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
  readonly status = `SMTP via ${smtp.host ?? 'unknown host'}`;
  private transporter: Transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user!, pass: smtp.pass! },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  async send(m: OutboundMessage): Promise<void> {
    const info = await this.transporter.sendMail({ from: smtp.from, to: m.to, subject: m.subject, text: m.text, html: m.html });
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
  // SMTP is used whenever the credentials are present, unless EMAIL_DRIVER=log is set explicitly. A missing
  // EMAIL_DRIVER or SMTP_HOST (easy to forget in the hosting dashboard) must not silently stop all email.
  if (process.env.EMAIL_DRIVER?.trim() === 'log') return new LogEmailChannel();
  if (smtp.missing.length === 0) return new SmtpEmailChannel();
  if (env.EMAIL_DRIVER === 'smtp' || smtp.user || smtp.pass) {
    logger.warn({ missing: smtp.missing }, 'SMTP is not fully configured; emails are only logged');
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

/** Non-secret email setup summary for /api/health: the driver in use and the names of missing settings. */
export const emailHealth = {
  driver: emailIsDelivered ? 'smtp' : 'log',
  ...(emailIsDelivered ? {} : { missing: smtp.missing }),
};
