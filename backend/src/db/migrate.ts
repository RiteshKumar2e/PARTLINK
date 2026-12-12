import path from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { db, client, initDatabase } from './client.js';
import { logger } from '../lib/logger.js';

export async function runMigrations(): Promise<void> {
  await initDatabase();
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), 'migrations') });
}

const isEntry = process.argv[1] && /migrate\.(ts|js)$/.test(process.argv[1]);
if (isEntry) {
  runMigrations()
    .then(() => {
      logger.info('Database migrations applied');
      client.close();
    })
    .catch((err: unknown) => {
      logger.error({ err: err instanceof Error ? err.message : err }, 'Migration failed');
      process.exit(1);
    });
}
