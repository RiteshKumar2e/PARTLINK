import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { env, isProd, isTest, enforceHttps } from './config/env.js';
import { logger } from './lib/logger.js';
import { eq } from 'drizzle-orm';
import { client, db } from './db/client.js';
import { inventoryImages } from './db/schema.js';
import { sweepExpired } from './modules/requests/requests.service.js';
import { emailHealth } from './modules/notifications/channels.js';
import { loadSession, requireVerifiedAccess } from './middleware/auth.js';
import { CLIENT_HEADER, requireClientHeader } from './middleware/csrf.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { uploadRoot } from './modules/inventory/images.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { organizationsRouter } from './modules/organizations/organizations.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { matchingRouter } from './modules/matching/matching.routes.js';
import { requestsRouter } from './modules/requests/requests.routes.js';
import { quotationsRouter } from './modules/quotations/quotations.routes.js';
import { procurementsRouter } from './modules/procurements/procurements.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { areasRouter } from './modules/areas/areas.routes.js';
import { geoRouter } from './modules/geo/geo.routes.js';
import { partsRouter } from './modules/inventory/parts.routes.js';
import { requireHttps } from './middleware/https.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  if (enforceHttps) app.use(requireHttps);

  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // allow the SPA origin to load uploaded images
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
      credentials: true,
      allowedHeaders: ['Content-Type', CLIENT_HEADER],
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      maxAge: 600,
    }),
  );
  if (!isTest) {
    app.use(
      pinoHttp({
        logger,
        // Development stays quiet: only server errors are printed. Production keeps a one-line access log.
        customLogLevel: (_req, res, err) =>
          err || res.statusCode >= 500 ? 'error' : !isProd ? 'silent' : res.statusCode >= 400 ? 'warn' : 'info',
        serializers: {
          req: (r: { method: string; url: string }) => ({ method: r.method, url: r.url }),
          res: (r: { statusCode: number }) => ({ statusCode: r.statusCode }),
        },
      }),
    );
  }
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // The API has no pages; the root only says what this is and where to look.
  app.get('/', (_req, res) => {
    res.json({ name: 'PARTLINK API', status: 'ok', health: '/api/health', app: env.APP_URL });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await client.execute('select 1');
      res.json({ status: 'ok', database: 'ok', email: emailHealth, time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'unreachable' });
    }
  });

  // Housekeeping for serverless hosting, where there is no background timer: an external scheduler
  // (cron-job.org, GitHub Actions, …) calls this every few minutes with the shared CRON_SECRET.
  app.get('/api/cron/sweep', async (req, res) => {
    const secret = env.CRON_SECRET;
    const given = req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? (typeof req.query.key === 'string' ? req.query.key : '');
    if (!secret || given !== secret) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
      return;
    }
    await sweepExpired(true);
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // Part photos are stored in the database; serve them from there. Names are server-generated and
  // never reused, so the response can be cached for a long time.
  app.get('/uploads/inventory/:file', async (req, res, next) => {
    const rows = await db
      .select({ mime: inventoryImages.mimeType, data: inventoryImages.data })
      .from(inventoryImages)
      .where(eq(inventoryImages.fileName, req.params.file))
      .limit(1);
    const img = rows[0];
    if (!img?.data) return next(); // older uploads still on disk: handled by the static route below
    res.setHeader('Content-Type', img.mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(img.data);
  });

  // Uploaded images: server-generated names only, served with nosniff and long caching.
  app.use(
    '/uploads',
    express.static(uploadRoot, {
      fallthrough: false,
      index: false,
      dotfiles: 'deny',
      maxAge: '30d',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  );

  const api = express.Router();
  api.use(apiLimiter, loadSession, requireClientHeader);
  api.use('/auth', authRouter);
  api.use('/organizations', organizationsRouter);
  // Business features stay closed until the email and the organization are verified.
  api.use('/inventory', requireVerifiedAccess, inventoryRouter);
  api.use('/matching', requireVerifiedAccess, matchingRouter);
  api.use('/requests', requireVerifiedAccess, requestsRouter);
  api.use('/quotations', requireVerifiedAccess, quotationsRouter);
  api.use('/procurements', requireVerifiedAccess, procurementsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/analytics', requireVerifiedAccess, analyticsRouter);
  api.use('/admin', adminRouter);
  api.use('/geo', geoRouter);
  api.use('/areas', areasRouter);
  api.use('/parts', partsRouter);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
