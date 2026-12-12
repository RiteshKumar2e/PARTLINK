import { Router } from 'express';
import { auth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { ok } from '../../lib/http.js';
import { orgAnalytics } from './analytics.service.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requirePermission('analytics.view'));

analyticsRouter.get('/overview', async (req, res) => {
  ok(res, await orgAnalytics(auth(req).org));
});
