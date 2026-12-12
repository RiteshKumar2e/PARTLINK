import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      error: { code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST', message: tooLarge ? 'File is too large.' : err.message },
    });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Malformed JSON body.' } });
    return;
  }
  const msg = String((err as { message?: unknown })?.message ?? '') + String((err as { cause?: unknown })?.cause ?? '');
  if (/SQLITE_BUSY|database is locked/i.test(msg)) {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'Another update to this record was in progress. Reload and try again.' } });
    return;
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|SERVER_ERROR|HRANA/i.test(msg)) {
    logger.error({ err, path: req.path }, 'Database unavailable');
    res.status(503).json({ error: { code: 'INTERNAL', message: 'The database is temporarily unreachable. Please try again shortly.' } });
    return;
  }
  logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. The error has been logged.' } });
}
