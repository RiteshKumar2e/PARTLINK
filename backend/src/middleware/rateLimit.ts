import { rateLimit } from 'express-rate-limit';
import { isTest } from '../config/env.js';

const handler = { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait and try again.' } };

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: handler,
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: isTest ? 10_000 : 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: handler,
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: isTest ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: handler,
});
