import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { env } from '../config/env.js';
import * as schema from './schema.js';

/**
 * Single connection to the hosted Turso database. There is deliberately no local or
 * in-memory fallback: if Turso is unreachable, operations fail with a clear error.
 */
export const client = createClient({
  url: env.TURSO_DATABASE_URL,
  authToken: env.TURSO_AUTH_TOKEN,
});

export const db = drizzle(client, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export class DatabaseUnavailableError extends Error {}

/** Verifies connectivity to Turso and fails fast with an actionable message. */
export async function initDatabase(): Promise<void> {
  try {
    await client.execute('select 1');
  } catch (err) {
    const host = env.TURSO_DATABASE_URL.replace(/^[a-z]+:\/\//, '').split('/')[0];
    throw new DatabaseUnavailableError(
      `Cannot connect to the Turso database at ${host}: ${(err as Error).message}. ` +
        'Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in backend/.env and your network connection.',
    );
  }
}
