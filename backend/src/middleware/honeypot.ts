import type { NextFunction, Request, Response } from 'express';
import { logger } from '../lib/logger.js';

/** Hidden form field that people never see or fill in; automated sign-up bots usually do. */
export const HONEYPOT_FIELD = 'company_url';

/**
 * Spam protection for public forms. A filled honeypot is answered with `fake` (or a generic rejection)
 * so bots get no signal about what was detected; the request never reaches the handler.
 */
export function honeypot(fake?: (res: Response) => void) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const value = (req.body as Record<string, unknown> | undefined)?.[HONEYPOT_FIELD];
    if (typeof value === 'string' && value.trim() !== '') {
      logger.warn({ path: req.path }, 'Honeypot field filled; request discarded');
      if (fake) fake(res);
      else res.status(400).json({ error: { code: 'REQUEST_REJECTED', message: 'The request could not be completed.' } });
      return;
    }
    next();
  };
}
