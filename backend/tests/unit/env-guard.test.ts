import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';

/** Loads src/config/env.ts in a child process with the given variables and returns its exit status. */
function loadEnv(vars: Record<string, string>) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "await import('./src/config/env.ts'); console.log('LOADED')"], {
    env: { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', DOTENV_CONFIG_PATH: 'nonexistent.env', ...vars },
    encoding: 'utf8',
    cwd: process.cwd(),
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

// Each case boots a fresh Node process; allow for slow machines instead of failing on the 5 s default.
describe('Turso-only database configuration', { timeout: 30_000 }, () => {
  it('refuses to start without Turso credentials', () => {
    const r = loadEnv({});
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/TURSO_DATABASE_URL/);
  });

  it('refuses local SQLite files and in-memory databases', () => {
    for (const url of ['file:./data/partlink.db', ':memory:', 'file::memory:']) {
      const r = loadEnv({ TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: 'x'.repeat(40) });
      expect(r.code, url).toBe(1);
      expect(r.out).toMatch(/hosted Turso URL/);
    }
  });

  it('accepts a hosted libsql:// URL', () => {
    const r = loadEnv({ TURSO_DATABASE_URL: 'libsql://partlink-acme.turso.io', TURSO_AUTH_TOKEN: 'x'.repeat(40) });
    expect(r.out).toMatch(/LOADED/);
  });
});
