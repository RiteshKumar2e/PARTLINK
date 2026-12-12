import { beforeAll, describe, expect, it } from 'vitest';
import { itemPayload, registerOrg, setupDb } from './helpers.js';
import { deriveStatus } from '../../src/modules/inventory/inventory.service.js';

beforeAll(setupDb);

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);

describe('inventory CRUD', () => {
  it('creates, reads, updates, verifies and archives an item', async () => {
    const { agent } = await registerOrg('supplier');
    const created = await agent.post('/api/inventory').send(itemPayload({ storageLocation: 'Rack B-4' }));
    expect(created.status).toBe(201);
    const item = created.body.data;
    expect(item.status).toBe('available');
    expect(item.stockConfidence.level).toBe('confirmed');
    expect(item.specs.map((s: { key: string }) => s.key)).toEqual(
      expect.arrayContaining(['bore_diameter', 'outer_diameter', 'width', 'seal_type']),
    );

    const upd = await agent.patch(`/api/inventory/${item.id}`).send({ quantityAvailable: 4, price: 470.5 });
    expect(upd.status).toBe(200);
    expect(upd.body.data.quantityAvailable).toBe(4);
    expect(upd.body.data.priceMinor).toBe(47050);

    const zero = await agent.patch(`/api/inventory/${item.id}`).send({ quantityAvailable: 0 });
    expect(zero.body.data.status).toBe('unavailable');

    expect((await agent.post(`/api/inventory/${item.id}/verify`)).status).toBe(200);
    expect((await agent.delete(`/api/inventory/${item.id}`)).status).toBe(204);
    expect((await agent.get(`/api/inventory/${item.id}`)).status).toBe(404);
  });

  it('marks unconfirmed stock as pending verification, never available', async () => {
    const { agent } = await registerOrg('supplier');
    const res = await agent.post('/api/inventory').send(itemPayload({ confirmStock: false }));
    expect(res.body.data.status).toBe('pending_verification');
    expect(res.body.data.stockConfidence.level).toBe('unconfirmed');
  });

  it('validates input with field-level errors', async () => {
    const { agent } = await registerOrg('supplier');
    const res = await agent.post('/api/inventory').send(itemPayload({ category: 'spaceships', quantityAvailable: -1 }));
    expect(res.status).toBe(422);
    expect(res.body.error.details.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['category', 'quantityAvailable']),
    );
  });

  it('searches, filters, sorts and paginates own inventory', async () => {
    const { agent } = await registerOrg('repair_shop');
    for (let i = 0; i < 7; i++) {
      await agent.post('/api/inventory').send(itemPayload({ name: `Motor ${i}`, partNumber: `M-${i}`, category: 'motors_drives', condition: i % 2 ? 'used' : 'refurbished', quantityAvailable: i + 1, specs: [] }));
    }
    await agent.post('/api/inventory').send(itemPayload());
    const page1 = await agent.get('/api/inventory?pageSize=5&page=1&sort=quantity&dir=asc');
    expect(page1.body.meta).toMatchObject({ total: 8, pageSize: 5, pageCount: 2 });
    expect(page1.body.data[0].quantityAvailable).toBe(1);
    const used = await agent.get('/api/inventory?condition=used');
    expect(used.body.data.every((i: { condition: string }) => i.condition === 'used')).toBe(true);
    const search = await agent.get('/api/inventory?q=6205');
    expect(search.body.data).toHaveLength(1);
  });

  it('accepts real images only, by content', async () => {
    const { agent } = await registerOrg('supplier');
    const item = (await agent.post('/api/inventory').send(itemPayload())).body.data;
    const ok = await agent.post(`/api/inventory/${item.id}/images`).attach('image', PNG, 'photo.png');
    expect(ok.status).toBe(201);
    expect(ok.body.data.images[0].url).toMatch(/^\/uploads\/inventory\/[0-9a-f-]{36}\.png$/);
    const fake = await agent
      .post(`/api/inventory/${item.id}/images`)
      .attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(fake.status).toBe(415);
  });
});

describe('stock status derivation', () => {
  it('derives status from quantities and verification', () => {
    const v = new Date();
    expect(deriveStatus({ quantityAvailable: 5, quantityReserved: 0, lastVerifiedAt: v })).toBe('available');
    expect(deriveStatus({ quantityAvailable: 5, quantityReserved: 5, lastVerifiedAt: v })).toBe('reserved');
    expect(deriveStatus({ quantityAvailable: 0, quantityReserved: 0, lastVerifiedAt: v })).toBe('unavailable');
    expect(deriveStatus({ quantityAvailable: 5, quantityReserved: 0, lastVerifiedAt: null })).toBe('pending_verification');
    expect(deriveStatus({ quantityAvailable: 5, quantityReserved: 0, lastVerifiedAt: v }, true)).toBe('unavailable');
  });
});
