import { Router } from 'express';
import { auth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { ok } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { badRequest } from '../../lib/errors.js';
import { EmptyQueryError, findMatches } from './engine.js';
import { normalizeSpec } from './specs.js';
import { searchSchema } from './matching.schemas.js';

export const matchingRouter = Router();
matchingRouter.use(requireAuth, requirePermission('parts.search'));

matchingRouter.post('/search', async (req, res) => {
  const q = parse(searchSchema, req.body);
  const { org } = auth(req);
  const origin = org.latitude != null && org.longitude != null ? { lat: org.latitude, lng: org.longitude } : null;
  try {
    const outcome = await findMatches({
      ...q,
      specs: q.specs.map((s) => normalizeSpec(s)),
      origin,
      excludeOrgId: org.id,
    });
    ok(res, { ...outcome, origin, originLabel: [org.city, org.country].filter(Boolean).join(', ') });
  } catch (err) {
    if (err instanceof EmptyQueryError) throw badRequest(err.message);
    throw err;
  }
});
