import type { Organization, User } from '../db/schema.js';

declare global {
  namespace Express {
    interface Request {
      auth?: { user: User; org: Organization; sessionId: string };
    }
  }
}

export {};
