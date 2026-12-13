import { config as loadDotenv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/**
 * backend/.env is the single source of configuration. It is found by absolute path (works from any
 * working directory, for src/ and dist/ alike). In development its values also override stale
 * variables left in the shell. Tests keep their own variables (integration tests point at a separate
 * test database), and production keeps the variables set by the hosting platform.
 */
const ENV_FILE = process.env.DOTENV_CONFIG_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../.env');
const mode = process.env.NODE_ENV;
loadDotenv({ path: ENV_FILE, override: mode !== 'test' && mode !== 'production', quiet: true });

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Hosted Turso is the only supported database. Local files and in-memory URLs are refused.
  TURSO_DATABASE_URL: z
    .string({ message: 'TURSO_DATABASE_URL is required (hosted Turso database URL).' })
    .trim()
    .regex(/^(libsql|https|wss):\/\/[^\s]+$/, 'TURSO_DATABASE_URL must be a hosted Turso URL (libsql://…, https:// or wss://). Local files are not allowed.')
    .refine((v) => !v.includes('your-database-your-org'), 'TURSO_DATABASE_URL is still the placeholder from .env.example. Create a database (turso db create partlink), then paste the URL from "turso db show partlink --url" into backend/.env.'),
  TURSO_AUTH_TOKEN: z
    .string({ message: 'TURSO_AUTH_TOKEN is required.' })
    .trim()
    .refine((v) => v !== 'your-turso-auth-token', 'TURSO_AUTH_TOKEN is still the placeholder. Create one with "turso db tokens create partlink" and paste it into backend/.env.')
    .refine((v) => v.length >= 20, 'TURSO_AUTH_TOKEN looks invalid.'),
  ENFORCE_HTTPS: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(14),
  COOKIE_SECURE: bool,
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),
  STOCK_STALE_DAYS: z.coerce.number().int().positive().default(14),
  DOWNTIME_BASELINE_HOURS: z.coerce.number().positive().default(72),
  EMAIL_DRIVER: z.enum(['log', 'smtp']).default('log'),
  EMAIL_FROM: z.string().default('PARTLINK <no-reply@partlink.local>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(), // accepted as another name for SMTP_PASS
  WHATSAPP_ENABLED: bool,
  // WhatsApp / SMS alerts for urgent requests, through Twilio. Without these, alerts go by email only.
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  /** WhatsApp-enabled sender number, e.g. +14155238886 (the Twilio sandbox). Used first when set. */
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  /** SMS sender number or approved sender ID. */
  TWILIO_SMS_FROM: z.string().optional(),
  /** Shared secret for GET /api/cron/sweep (an external scheduler calls it every few minutes). */
  CRON_SECRET: z.string().optional(),
  /** Enables reading photos of paper stock registers (POST /api/inventory/import/scan). */
  ANTHROPIC_API_KEY: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  console.error(process.env.VERCEL ? 'Set them in Vercel: Project > Settings > Environment Variables, then redeploy.' : 'Set the values in backend/.env (see backend/.env.example).');
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
/** HTTPS is required in production unless explicitly disabled (e.g. to try a production build locally). */
export const enforceHttps = isProd && env.ENFORCE_HTTPS !== 'false';
