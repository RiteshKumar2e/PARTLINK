import { Router } from 'express';
import { auth, requireAuth, requirePermission, requireVerifiedEmail } from '../../middleware/auth.js';
import { noContent, ok, paged } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { listQuotationsSchema, respondSchema } from './quotations.schemas.js';
import * as svc from './quotations.service.js';

export const quotationsRouter = Router();
quotationsRouter.use(requireAuth, requirePermission('requests.respond'));

const actorOf = (req: Parameters<typeof auth>[0]) => ({ userId: auth(req).user.id, org: auth(req).org });

quotationsRouter.get('/', async (req, res) => {
  const q = parse(listQuotationsSchema, req.query);
  const { items, total } = await svc.listQuotations(auth(req).org, q);
  paged(res, items, { page: q.page, pageSize: q.pageSize, total });
});

quotationsRouter.post('/:id/accept', requirePermission('requests.create'), requireVerifiedEmail, async (req, res) => {
  ok(res, await svc.acceptQuotation(req.params.id, actorOf(req)));
});

quotationsRouter.post('/:id/reject', requirePermission('requests.create'), async (req, res) => {
  const { note } = parse(respondSchema, req.body ?? {});
  await svc.rejectQuotation(req.params.id, actorOf(req), note);
  noContent(res);
});

quotationsRouter.post('/:id/withdraw', async (req, res) => {
  await svc.withdrawQuotation(req.params.id, actorOf(req));
  noContent(res);
});
