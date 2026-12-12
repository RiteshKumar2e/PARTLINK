import { Router } from 'express';
import { z } from 'zod';
import { PROCUREMENT_STATUSES } from '../../db/schema.js';
import { auth, requireAuth } from '../../middleware/auth.js';
import { ok, paged } from '../../lib/http.js';
import { optionalText, pageQuery, parse } from '../../lib/validate.js';
import * as svc from './procurements.service.js';

export const procurementsRouter = Router();
procurementsRouter.use(requireAuth);

procurementsRouter.get('/', async (req, res) => {
  const q = parse(
    pageQuery.extend({
      role: z.enum(['all', 'buyer', 'supplier']).default('all'),
      status: z.enum(PROCUREMENT_STATUSES).optional(),
    }),
    req.query,
  );
  const { items, total } = await svc.listProcurements(auth(req).org, q);
  paged(res, items, { page: q.page, pageSize: q.pageSize, total });
});

procurementsRouter.get('/:id', async (req, res) => {
  ok(res, await svc.getProcurement(req.params.id, auth(req).org));
});

procurementsRouter.post('/:id/status', async (req, res) => {
  const body = parse(
    z.object({ status: z.enum(['in_fulfilment', 'delivered', 'completed', 'cancelled']), note: optionalText(500) }),
    req.body,
  );
  const a = auth(req);
  ok(res, await svc.updateProcurementStatus(req.params.id, body.status, { userId: a.user.id, org: a.org }, body.note));
});
