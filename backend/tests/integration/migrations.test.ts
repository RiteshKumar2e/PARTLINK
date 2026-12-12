import { describe, expect, it } from 'vitest';
import { client } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';

describe('database migrations', () => {
  it('apply cleanly to an empty database and are idempotent', async () => {
    await runMigrations();
    await runMigrations();
    const tables = await client.execute("select name from sqlite_master where type = 'table' order by name");
    const names = tables.rows.map((r) => r.name);
    for (const t of ['organizations', 'users', 'sessions', 'inventory_items', 'inventory_specs', 'part_requests', 'request_matches', 'quotations', 'procurements', 'notifications', 'audit_logs', 'listing_reports']) {
      expect(names).toContain(t);
    }
  });

  it('enforces foreign keys and key unique indexes', async () => {
    await expect(
      client.execute({
        sql: "insert into users (id, organization_id, email, password_hash, full_name) values ('fk-probe', 'no-such-org', 'fk@example.test', 'x', 'x')",
        args: [],
      }),
    ).rejects.toThrow(/FOREIGN KEY/i);
    const idx = await client.execute("select name from sqlite_master where type = 'index'");
    const names = idx.rows.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['proc_request_uq', 'proc_quotation_uq', 'quote_active_uq', 'users_email_uq']));
  });
});
