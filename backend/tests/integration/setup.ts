import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll } from 'vitest';
import { config } from 'dotenv';

/**
 * Integration tests run against a SEPARATE hosted Turso database (TURSO_TEST_DATABASE_URL),
 * never the application database and never a local file. Records created by a test file are
 * deleted when that file finishes.
 */
const fromFile = config({ path: path.resolve(process.cwd(), '.env'), quiet: true }).parsed ?? {};
const testUrl = process.env.TURSO_TEST_DATABASE_URL || fromFile.TURSO_TEST_DATABASE_URL;
const testToken = process.env.TURSO_TEST_AUTH_TOKEN || fromFile.TURSO_TEST_AUTH_TOKEN;
const appUrl = fromFile.TURSO_DATABASE_URL;
if (!testUrl || !testToken) throw new Error('TURSO_TEST_DATABASE_URL and TURSO_TEST_AUTH_TOKEN are required for integration tests.');
if (appUrl && testUrl === appUrl) {
  throw new Error('TURSO_TEST_DATABASE_URL must point to a separate Turso database, not the application database.');
}

process.env.NODE_ENV = 'test';
process.env.TURSO_DATABASE_URL = testUrl;
process.env.TURSO_AUTH_TOKEN = testToken;
// Uploaded images (files, not database records) go to a throwaway temp directory.
const dir = path.join(os.tmpdir(), 'partlink-tests', randomUUID());
fs.mkdirSync(dir, { recursive: true });
process.env.UPLOAD_DIR = path.join(dir, 'uploads');
process.env.BREVO_API_KEY = ''; // tests never send real email
process.env.APP_URL = 'http://localhost:5173';
process.env.CORS_ORIGINS = 'http://localhost:5173';

afterAll(async () => {
  const { cleanupCreatedOrgs } = await import('./helpers.js');
  await cleanupCreatedOrgs();
});
