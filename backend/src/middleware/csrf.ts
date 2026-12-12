import type { NextFunction, Request, Response } from 'express';
import { forbidden } from '../lib/errors.js';

export const CLIENT_HEADER = 'x-partlink-client';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for cookie sessions: state-changing requests must carry a custom header.
 * Browsers cannot attach custom headers cross-site without a CORS preflight, which our
 * CORS allow-list rejects for unknown origins. Combined with SameSite=Lax cookies.
 */
export function requireClientHeader(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE.has(req.method)) return next();
  if (!req.get(CLIENT_HEADER)) throw forbidden('Missing client header.');
  next();
}
