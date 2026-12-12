import { Router } from 'express';
import { auth, requireAuth, requirePermission, requireVerifiedEmail } from '../../middleware/auth.js';
import { ok, paged } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { forbidden } from '../../lib/errors.js';
import { can } from '../permissions.js';
import { cancelSchema, createRequestSchema, listRequestsSchema } from './requests.schemas.js';
import * as svc from './requests.service.js';
import { submitQuotationSchema } from '../quotations/quotations.schemas.js';
import { submitQuotation } from '../quotations/quotations.service.js';

export const requestsRouter = Router();
requestsRouter.use(requireAuth);

const actorOf = (req: Parameters<typeof auth>[0]) => ({ userId: auth(req).user.id, org: auth(req).org });

requestsRouter.get('/', async (req, res) => {
  const q = parse(listRequestsSchema, req.query);
  const { org } = auth(req);
  if (q.scope === 'mine' && !can(org.type, 'requests.create')) throw forbidden();
  if (q.scope === 'incoming' && !can(org.type, 'requests.respond')) throw forbidden();
  const { items, total } = await svc.listRequests(org, q);
  paged(res, items, { page: q.page, pageSize: q.pageSize, total });
});

requestsRouter.post('/', requirePermission('requests.create'), requireVerifiedEmail, async (req, res) => {
  const input = parse(createRequestSchema, req.body);
  ok(res, await svc.createRequest(input, actorOf(req)), 201);
});

requestsRouter.get('/:id', async (req, res) => {
  ok(res, await svc.getRequestForOrg(req.params.id, auth(req).org));
});

requestsRouter.get('/:id/matches', requirePermission('requests.create'), async (req, res) => {
  ok(res, await svc.liveMatchesForOwner(req.params.id, auth(req).org));
});

requestsRouter.post('/:id/cancel', requirePermission('requests.create'), async (req, res) => {
  const { reason } = parse(cancelSchema, req.body ?? {});
  ok(res, await svc.cancelRequest(req.params.id, actorOf(req), reason));
});

requestsRouter.post('/:id/quotations', requirePermission('quotations.submit'), requireVerifiedEmail, async (req, res) => {
  const input = parse(submitQuotationSchema, req.body);
  ok(res, await submitQuotation(req.params.id, input, actorOf(req)), 201);
});
