import { config } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Integration tests need a dedicated hosted Turso test database; without one, only unit tests run.
const env = { ...(config({ quiet: true }).parsed ?? {}), ...process.env };
const hasTestDb = Boolean(env.TURSO_TEST_DATABASE_URL && env.TURSO_TEST_AUTH_TOKEN);
if (!hasTestDb) {
  console.warn(
    '\n[partlink] TURSO_TEST_DATABASE_URL / TURSO_TEST_AUTH_TOKEN not set — running unit tests only.\n' +
      '           Integration tests (API, auth, RBAC, inventory, import, matching, lifecycle, migrations) are NOT run.\n',
  );
}

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.ts'] } },
      ...(hasTestDb
        ? [
            {
              test: {
                name: 'integration',
                environment: 'node',
                include: ['tests/integration/**/*.test.ts'],
                setupFiles: ['tests/integration/setup.ts'],
                fileParallelism: false,
                testTimeout: 60000,
                hookTimeout: 120000,
              },
            },
          ]
        : []),
    ],
  },
});
