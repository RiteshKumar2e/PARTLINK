import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';

export interface OutboundMessage {
  to: string;
  subject: string;
  text: string;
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
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  async send(m: OutboundMessage): Promise<void> {
    await this.transporter.sendMail({ from: env.EMAIL_FROM, to: m.to, subject: m.subject, text: m.text });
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

/** Fire-and-forget delivery: an email outage must never fail the business transaction. */
export function deliverEmail(message: OutboundMessage): void {
  emailChannel.send(message).catch((err: unknown) => logger.error({ err, to: message.to }, 'Email delivery failed'));
}
