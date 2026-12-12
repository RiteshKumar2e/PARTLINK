import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { client } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { sweepExpired } from './modules/requests/requests.service.js';

const NETWORK_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

/** The first network error code found along the error's `cause` chain, if any. */
function networkCode(err: unknown): string | undefined {
  for (let e: unknown = err, depth = 0; e && depth < 6; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && NETWORK_CODES.has(code)) return code;
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

const isNetworkError = (err: unknown): boolean => networkCode(err) !== undefined;

async function main(): Promise<void> {
  await runMigrations();
  const app = createApp();
  const server = app.listen(env.PORT, () => logger.info(`PARTLINK API listening on :${env.PORT}`));

  // Periodic housekeeping: expire overdue requests and lapsed quotations.
  // A lost connection to Turso is reported once in one line (and once more when it comes back),
  // not as a full stack trace every ten minutes. Other failures are still logged in full.
  let offline = false;
  const sweep = setInterval(() => {
    sweepExpired(true)
      .then(() => {
        if (offline) logger.info('Database reachable again; expiry sweep resumed');
        offline = false;
      })
      .catch((err: unknown) => {
        if (isNetworkError(err)) {
          if (!offline) logger.warn(`Database unreachable (${networkCode(err)}); check the internet connection. Will retry every 10 minutes.`);
          offline = true;
          return;
        }
        logger.error({ err }, 'Expiry sweep failed');
      });
  }, 10 * 60 * 1000);

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    clearInterval(sweep);
    server.close(() => {
      client.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
