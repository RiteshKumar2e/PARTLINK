import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
// `drizzle-kit generate` only reads the schema; commands that touch the database need Turso credentials.
const needsDb = !process.argv.includes('generate');
if (needsDb && (!url || !/^(libsql|https|wss):\/\//.test(url) || !authToken)) {
  throw new Error('Set TURSO_DATABASE_URL (hosted libsql:// URL) and TURSO_AUTH_TOKEN in backend/.env.');
}

export default defineConfig({
  dialect: 'turso',
  schema: './src/db/schema.ts',
  out: './migrations',
  dbCredentials: { url: url ?? 'libsql://not-configured', authToken },
});
