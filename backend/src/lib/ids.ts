import { randomUUID, randomBytes, createHash } from 'node:crypto';

export const newId = (): string => randomUUID();

/** Opaque random token for sessions and email links (URL-safe). */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** Tokens are stored hashed so a database leak does not expose live sessions. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Human-readable reference such as REQ-7F3K2A for requests and transactions. */
export const shortRef = (prefix: string): string =>
  `${prefix}-${randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;

/** Public code printed on a part's QR label, e.g. PL-3FA92C1B (8 hex digits, about 4 billion values). */
export const newPartCode = (): string => `PL-${randomBytes(4).toString('hex').toUpperCase()}`;
