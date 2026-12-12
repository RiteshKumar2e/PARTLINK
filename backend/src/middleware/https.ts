import type { NextFunction, Request, Response } from 'express';

/**
 * Production HTTPS enforcement (behind a TLS-terminating proxy; `trust proxy` makes req.secure honour
 * X-Forwarded-Proto). Safe methods are redirected with 308; anything else is refused so credentials and
 * request bodies are never accepted over plain HTTP. The health check stays reachable for load balancers.
 */
export function requireHttps(req: Request, res: Response, next: NextFunction): void {
  if (req.secure || req.path === '/api/health') return next();
  if (req.method === 'GET' || req.method === 'HEAD') {
    res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
    return;
  }
  res.status(403).json({ error: { code: 'HTTPS_REQUIRED', message: 'This API only accepts HTTPS requests.' } });
}
