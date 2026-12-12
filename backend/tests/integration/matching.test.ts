import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { bearingSpecs, itemPayload, registerOrg, setupDb, setVerified, type RegisteredOrg } from './helpers.js';
import { db } from '../../src/db/client.js';
import { inventoryItems } from '../../src/db/schema.js';

describe('matching engine', () => {
  let buyer: RegisteredOrg;
  let near: RegisteredOrg;
  let far: RegisteredOrg;

  beforeAll(async () => {
    await setupDb();
    buyer = await registerOrg('factory', { lat: 18.76, lng: 73.86 }); // Chakan
    near = await registerOrg('supplier', { lat: 18.63, lng: 73.8 }); // Pimpri ~16 km
    far = await registerOrg('supplier', { lat: 19.99, lng: 73.79 }); // Nashik ~137 km
    await setVerified(near.orgId);

    await near.agent.post('/api/inventory').send(itemPayload()); // exact
    await near.agent.post('/api/inventory').send(itemPayload({ manufacturer: 'NSK', partNumber: '6205DDU' })); // spec match
    await near.agent.post('/api/inventory').send(itemPayload({ partNumber: '6205-2Z', specs: bearingSpecs('2Z') })); // seal conflict
    await near.agent.post('/api/inventory').send(itemPayload({ partNumber: '6206-2RS1', specs: [
      { label: 'Bore diameter', value: '30', unit: 'mm' }, { label: 'Outer diameter', value: '62', unit: 'mm' }, { label: 'Width', value: '16', unit: 'mm' }, { label: 'Seal type', value: '2RS' },
    ] })); // bore conflict despite similar name
    await near.agent.post('/api/inventory').send(itemPayload({ manufacturer: null, partNumber: '6205-2RS', specs: [{ label: 'Bore', value: '25', unit: 'mm' }] })); // related PN, specs incomplete
    await near.agent.post('/api/inventory').send(itemPayload({ visibility: 'private', partNumber: '6205-2RS1' })); // private — never visible
    const stale = await far.agent.post('/api/inventory').send(itemPayload());
    await db.update(inventoryItems).set({ lastVerifiedAt: new Date(Date.now() - 60 * 86_400_000) }).where(eq(inventoryItems.id, stale.body.data.id));
    await buyer.agent.post('/api/inventory').send(itemPayload()); // own item — excluded from own search
  });

  const search = (body: Record<string, unknown>) => buyer.agent.post('/api/matching/search').send(body);

  it('ranks exact part-number matches first and explains why', async () => {
    const res = await search({ partNumber: '6205 2RS1', category: 'bearings', specs: bearingSpecs(), quantity: 4 });
    expect(res.status).toBe(200);
    const { results, counts } = res.body.data;
    expect(results[0].tier).toBe('exact');
    expect(results[0].supplier.id).toBe(near.orgId); // nearer + verified + fresh beats far stale
    expect(results[0].reasons.map((r: { text: string }) => r.text)).toEqual(
      expect.arrayContaining([expect.stringMatching(/part number matches/i), expect.stringMatching(/covers required 4/)]),
    );
    expect(counts.exact).toBe(2);
    expect(counts.specification).toBe(1);
  });

  it('excludes listings whose stated specs conflict, even with a similar name', async () => {
    const res = await search({ text: 'deep groove ball bearing', category: 'bearings', specs: bearingSpecs() });
    const pns = res.body.data.results.map((r: { item: { partNumber: string } }) => r.item.partNumber);
    expect(pns).not.toContain('6205-2Z');
    expect(pns).not.toContain('6206-2RS1');
    const reasons = res.body.data.excluded.map((e: { reason: string }) => e.reason).join(' | ');
    expect(reasons).toMatch(/Seal type: listed 2Z, required 2RS/);
    expect(reasons).toMatch(/Bore diameter: listed 30 mm, required 25 mm/);
  });

  it('labels spec-equivalent parts without claiming verified compatibility', async () => {
    const res = await search({ partNumber: '6205-2RS1', category: 'bearings', specs: bearingSpecs() });
    const nsk = res.body.data.results.find((r: { item: { partNumber: string } }) => r.item.partNumber === '6205DDU');
    expect(nsk.tier).toBe('specification');
    expect(nsk.reasons.map((r: { text: string }) => r.text).join(' ')).toMatch(/not a verified equivalent/);
  });

  it('marks incomplete listings as alternatives with the unconfirmed specs', async () => {
    const res = await search({ partNumber: '6205-2RS1', category: 'bearings', specs: bearingSpecs() });
    const alt = res.body.data.results.find((r: { item: { partNumber: string } }) => r.item.partNumber === '6205-2RS');
    expect(alt.tier).toBe('alternative');
    expect(alt.reasons.map((r: { text: string }) => r.text).join(' ')).toMatch(/Unconfirmed: .*Outer diameter/);
  });

  it('flags stale stock instead of presenting it as available', async () => {
    const res = await search({ partNumber: '6205-2RS1' });
    const stale = res.body.data.results.find((r: { supplier: { id: string } }) => r.supplier.id === far.orgId);
    expect(stale.stockConfidence.level).toBe('unconfirmed');
    const confirmedOnly = await search({ partNumber: '6205-2RS1', confirmedStockOnly: true });
    expect(confirmedOnly.body.data.results.some((r: { supplier: { id: string } }) => r.supplier.id === far.orgId)).toBe(false);
  });

  it('applies distance, condition and quantity constraints', async () => {
    const within50 = await search({ partNumber: '6205-2RS1', maxDistanceKm: 50 });
    expect(within50.body.data.results.every((r: { distanceKm: number }) => r.distanceKm <= 50)).toBe(true);
    expect(within50.body.data.results.some((r: { supplier: { id: string } }) => r.supplier.id === far.orgId)).toBe(false);
    const usedOnly = await search({ partNumber: '6205-2RS1', conditions: ['used'] });
    expect(usedOnly.body.data.results).toHaveLength(0);
    const full = await search({ partNumber: '6205-2RS1', quantity: 50, requireFullQuantity: true });
    expect(full.body.data.results).toHaveLength(0);
  });

  it('never returns own or private listings', async () => {
    const res = await search({ partNumber: '6205-2RS1' });
    const ids = res.body.data.results.map((r: { supplier: { id: string } }) => r.supplier.id);
    expect(ids).not.toContain(buyer.orgId);
    expect(res.body.data.results.filter((r: { tier: string }) => r.tier === 'exact')).toHaveLength(2);
  });

  it('rejects an empty query', async () => {
    expect((await search({})).status).toBe(400);
  });
});
