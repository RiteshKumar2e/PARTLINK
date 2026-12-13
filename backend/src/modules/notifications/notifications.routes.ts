import { Router } from 'express';
import { z } from 'zod';
import { auth, requireAuth } from '../../middleware/auth.js';
import { ok, noContent } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { listNotifications, markRead } from './notifications.service.js';
import { sweepExpired } from '../requests/requests.service.js';
import { logger } from '../../lib/logger.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res) => {
  // Every signed-in browser polls this once a minute, which makes it the heartbeat for housekeeping on
  // serverless hosting: expiring overdue requests and escalating urgent ones (throttled to once a minute).
  await sweepExpired().catch((err: unknown) => logger.error({ err }, 'Sweep failed'));
  const q = parse(
    z.object({ unread: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }),
    req.query,
  );
  ok(res, await listNotifications(auth(req).user.id, q.unread === 'true', q.limit));
});

notificationsRouter.post('/read', async (req, res) => {
  const body = parse(z.object({ ids: z.union([z.literal('all'), z.array(z.string().uuid()).max(200)]) }), req.body);
  await markRead(auth(req).user.id, body.ids);
  noContent(res);
});
