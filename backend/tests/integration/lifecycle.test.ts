import { beforeAll, describe, expect, it } from 'vitest';
import { bearingSpecs, inDays, itemPayload, registerOrg, setupDb, type RegisteredOrg } from './helpers.js';

beforeAll(setupDb);

const bearingRequest = (overrides: Record<string, unknown> = {}) => ({
  title: 'Line 3 conveyor down — bearing failed',
  partName: 'Deep groove ball bearing',
  manufacturer: 'SKF',
  partNumber: '6205-2RS1',
  category: 'bearings',
  quantity: 4,
  urgency: 'critical',
  requiredBy: inDays(2),
  machineInfo: 'Conveyor drive pulley',
  acceptableConditions: ['new'],
  specs: bearingSpecs(),
  ...overrides,
});

const quotePayload = (itemId: string | null, overrides: Record<string, unknown> = {}) => ({
  inventoryItemId: itemId,
  partDescription: 'SKF 6205-2RS1',
  manufacturer: 'SKF',
  partNumber: '6205-2RS1',
  condition: 'new',
  quantity: 4,
  unitPrice: 420,
  currency: 'INR',
  confirmAvailability: true,
  fulfilmentMethod: 'pickup',
  leadTimeNote: 'Ready for pickup within 2 hours',
  validUntil: inDays(1),
  ...overrides,
});

describe('emergency procurement — end to end', () => {
  let factoryA: RegisteredOrg;
  let factoryB: RegisteredOrg;
  let outsider: RegisteredOrg;
  let itemId: string;
  let requestId: string;
  let quotationId: string;
  let procurementId: string;

  beforeAll(async () => {
    factoryA = await registerOrg('factory', { name: 'Factory A', lat: 18.76, lng: 73.86 });
    factoryB = await registerOrg('factory', { name: 'Factory B', lat: 18.63, lng: 73.85 });
    outsider = await registerOrg('supplier', { name: 'Outsider', lat: 18.5, lng: 73.8 });
    const item = await factoryB.agent.post('/api/inventory').send(itemPayload({ quantityAvailable: 10 }));
    itemId = item.body.data.id;
  });

  it('1–3. Factory A creates an urgent request; PARTLINK discovers Factory B’s stock', async () => {
    const res = await factoryA.agent.post('/api/requests').send(bearingRequest());
    expect(res.status).toBe(201);
    requestId = res.body.data.id;
    expect(res.body.data.status).toBe('matching');
    expect(res.body.data.matchCount).toBeGreaterThanOrEqual(1);
    expect(res.body.data.reference).toMatch(/^REQ-/);

    const incoming = await factoryB.agent.get('/api/requests?scope=incoming&matchedOnly=true');
    expect(incoming.body.data.map((r: { id: string }) => r.id)).toContain(requestId);

    const detail = await factoryB.agent.get(`/api/requests/${requestId}`);
    expect(detail.body.data.myMatches[0]).toMatchObject({ itemId, tier: 'exact' });
    expect(detail.body.data.viewer.canQuote).toBe(true);

    const notes = await factoryB.agent.get('/api/notifications');
    expect(notes.body.data.items.some((n: { type: string }) => n.type === 'request.matched')).toBe(true);
  });

  it('4–5. Factory B confirms stock and submits a quotation', async () => {
    const noConfirm = await factoryB.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(itemId, { confirmAvailability: false }));
    expect(noConfirm.status).toBe(422);
    const wrongCondition = await factoryB.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(null, { condition: 'used' }));
    expect(wrongCondition.status).toBe(400);

    const res = await factoryB.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(itemId));
    expect(res.status).toBe(201);
    quotationId = res.body.data.id;
    expect(res.body.data.availabilityConfirmedAt).toBeTruthy();

    const dup = await factoryB.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(itemId));
    expect(dup.status).toBe(409);

    const own = await factoryA.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(null));
    expect(own.status).toBe(403);

    const req = await factoryA.agent.get(`/api/requests/${requestId}`);
    expect(req.body.data.status).toBe('quoted');
    expect(req.body.data.quotations).toHaveLength(1);
  });

  it('competing suppliers cannot see each other’s quotations', async () => {
    await outsider.agent.post(`/api/requests/${requestId}/quotations`).send(quotePayload(null, { partDescription: 'Generic 6205-2RS', unitPrice: 300, fulfilmentMethod: 'delivery' }));
    const asOutsider = await outsider.agent.get(`/api/requests/${requestId}`);
    expect(asOutsider.body.data.quotations).toHaveLength(1);
    expect(asOutsider.body.data.quotations[0].supplier.name).toBe('Outsider');
    const asBuyer = await factoryA.agent.get(`/api/requests/${requestId}`);
    expect(asBuyer.body.data.quotations).toHaveLength(2);
  });

  it('6–7. Factory A accepts; stock is reserved and the procurement is created', async () => {
    const res = await factoryA.agent.post(`/api/quotations/${quotationId}/accept`);
    expect(res.status).toBe(200);
    procurementId = res.body.data.procurementId;

    const req = await factoryA.agent.get(`/api/requests/${requestId}`);
    expect(req.body.data.status).toBe('accepted');
    const statuses = Object.fromEntries(req.body.data.quotations.map((q: { supplier: { name: string }; status: string }) => [q.supplier.name, q.status]));
    expect(statuses).toEqual({ 'Factory B': 'accepted', Outsider: 'rejected' });

    const item = await factoryB.agent.get(`/api/inventory/${itemId}`);
    expect(item.body.data).toMatchObject({ quantityAvailable: 10, quantityReserved: 4, quantityFree: 6 });

    // Reserved stock cannot be edited away.
    expect((await factoryB.agent.patch(`/api/inventory/${itemId}`).send({ quantityAvailable: 2 })).status).toBe(409);
    // A second acceptance is impossible.
    const outsiderQuote = req.body.data.quotations.find((q: { supplier: { name: string } }) => q.supplier.name === 'Outsider');
    expect((await factoryA.agent.post(`/api/quotations/${outsiderQuote.id}/accept`)).status).toBe(409);
  });

  it('status updates follow the allowed transitions and parties', async () => {
    expect((await factoryA.agent.post(`/api/procurements/${procurementId}/status`).send({ status: 'in_fulfilment' })).status).toBe(403);
    expect((await factoryB.agent.post(`/api/procurements/${procurementId}/status`).send({ status: 'completed' })).status).toBe(409);
    const dispatched = await factoryB.agent.post(`/api/procurements/${procurementId}/status`).send({ status: 'in_fulfilment', note: 'Packed, ready at gate 2' });
    expect(dispatched.status).toBe(200);
    expect((await factoryA.agent.get(`/api/requests/${requestId}`)).body.data.status).toBe('fulfilment');
    const done = await factoryA.agent.post(`/api/procurements/${procurementId}/status`).send({ status: 'completed', note: 'Fitted, line restarted' });
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('completed');

    const item = await factoryB.agent.get(`/api/inventory/${itemId}`);
    expect(item.body.data).toMatchObject({ quantityAvailable: 6, quantityReserved: 0 });
  });

  it('8. both organizations see the same transaction history', async () => {
    const a = await factoryA.agent.get(`/api/procurements/${procurementId}`);
    const b = await factoryB.agent.get(`/api/procurements/${procurementId}`);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.data.myRole).toBe('buyer');
    expect(b.body.data.myRole).toBe('supplier');
    const actions = a.body.data.history.map((h: { action: string }) => h.action);
    expect(actions).toEqual(
      expect.arrayContaining(['request.created', 'quotation.submitted', 'quotation.accepted', 'procurement.confirmed', 'procurement.in_fulfilment', 'procurement.completed']),
    );
    expect(b.body.data.history.map((h: { id: string }) => h.id)).toEqual(a.body.data.history.map((h: { id: string }) => h.id));

    const listA = await factoryA.agent.get('/api/procurements?role=buyer');
    const listB = await factoryB.agent.get('/api/procurements?role=supplier');
    expect(listA.body.data[0].id).toBe(procurementId);
    expect(listB.body.data[0].id).toBe(procurementId);
  });

  it('9. unauthorized organizations cannot access private records', async () => {
    expect((await outsider.agent.get(`/api/procurements/${procurementId}`)).status).toBe(404);
    expect((await outsider.agent.post(`/api/procurements/${procurementId}/status`).send({ status: 'cancelled' })).status).toBe(404);
    expect((await outsider.agent.post(`/api/quotations/${quotationId}/accept`)).status).toBe(403); // suppliers cannot accept at all
    expect((await outsider.agent.post(`/api/quotations/${quotationId}/withdraw`)).status).toBe(404);
    // Closed request is no longer visible except to parties who quoted (outsider did quote → sees only own quote)
    const view = await outsider.agent.get(`/api/requests/${requestId}`);
    expect(view.body.data.quotations.every((q: { supplier: { name: string } }) => q.supplier.name === 'Outsider')).toBe(true);
    expect(view.body.data.procurement).toBeNull();
    const stranger = await registerOrg('supplier');
    expect((await stranger.agent.get(`/api/requests/${requestId}`)).status).toBe(404);
  });

  it('analytics reflect the recorded transaction', async () => {
    const a = await factoryA.agent.get('/api/analytics/overview');
    const metric = (k: string) => a.body.data.buyer.find((m: { key: string }) => m.key === k);
    expect(metric('completed_procurements').value).toBe(1);
    expect(metric('completion_rate').value).toBe(100);
    expect(metric('downtime_avoided').basis).toBe('estimated');
    const b = await factoryB.agent.get('/api/analytics/overview');
    expect(b.body.data.supplier.find((m: { key: string }) => m.key === 'quote_acceptance').value).toBe(100);
  });
});

describe('transactional safeguards', () => {
  it('accepting two quotations concurrently results in exactly one procurement', async () => {
    const buyer = await registerOrg('factory');
    const s1 = await registerOrg('supplier');
    const s2 = await registerOrg('supplier');
    const req = (await buyer.agent.post('/api/requests').send(bearingRequest({ urgency: 'high' }))).body.data;
    const q1 = (await s1.agent.post(`/api/requests/${req.id}/quotations`).send(quotePayload(null))).body.data;
    const q2 = (await s2.agent.post(`/api/requests/${req.id}/quotations`).send(quotePayload(null, { unitPrice: 400 }))).body.data;

    const results = await Promise.all([
      buyer.agent.post(`/api/quotations/${q1.id}/accept`),
      buyer.agent.post(`/api/quotations/${q2.id}/accept`),
    ]);
    const codes = results.map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
    const list = await buyer.agent.get('/api/procurements');
    expect(list.body.meta.total).toBe(1);
  });

  it('refuses acceptance when the supplier no longer has the stock (no overselling)', async () => {
    const buyer = await registerOrg('factory');
    const s = await registerOrg('supplier');
    const item = (await s.agent.post('/api/inventory').send(itemPayload({ quantityAvailable: 4 }))).body.data;
    const req = (await buyer.agent.post('/api/requests').send(bearingRequest())).body.data;
    const q = (await s.agent.post(`/api/requests/${req.id}/quotations`).send(quotePayload(item.id))).body.data;
    await s.agent.patch(`/api/inventory/${item.id}`).send({ quantityAvailable: 1 });
    const res = await buyer.agent.post(`/api/quotations/${q.id}/accept`);
    expect(res.status).toBe(409);
    expect((await buyer.agent.get(`/api/requests/${req.id}`)).body.data.status).toBe('quoted'); // rolled back
  });

  it('cancelling an accepted request releases reserved stock', async () => {
    const buyer = await registerOrg('factory');
    const s = await registerOrg('supplier');
    const item = (await s.agent.post('/api/inventory').send(itemPayload({ quantityAvailable: 8 }))).body.data;
    const req = (await buyer.agent.post('/api/requests').send(bearingRequest())).body.data;
    const q = (await s.agent.post(`/api/requests/${req.id}/quotations`).send(quotePayload(item.id))).body.data;
    await buyer.agent.post(`/api/quotations/${q.id}/accept`);
    expect((await s.agent.get(`/api/inventory/${item.id}`)).body.data.quantityReserved).toBe(4);
    const cancel = await buyer.agent.post(`/api/requests/${req.id}/cancel`).send({ reason: 'Line repaired in-house' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancelled');
    expect((await s.agent.get(`/api/inventory/${item.id}`)).body.data.quantityReserved).toBe(0);
  });
});
