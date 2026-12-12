import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { client } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { sweepExpired } from './modules/requests/requests.service.js';

async function main(): Promise<void> {
  await runMigrations();
  const app = createApp();
  const server = app.listen(env.PORT, () => logger.info(`PARTLINK API listening on :${env.PORT}`));

  // Periodic housekeeping: expire overdue requests and lapsed quotations.
  const sweep = setInterval(() => {
    sweepExpired(true).catch((err: unknown) => logger.error({ err }, 'Expiry sweep failed'));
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
