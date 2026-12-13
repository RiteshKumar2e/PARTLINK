import type { Me } from '../api/types';

/**
 * A business account stays locked until its email is verified and PARTLINK has verified the organization.
 * Mirrors isAccessLocked on the server, which enforces it.
 */
export const isLocked = (me: Me): boolean =>
  me.organization.type !== 'platform' && (!me.user.emailVerified || me.organization.verificationStatus !== 'verified');

/** Pages a locked account can still open. */
export const OPEN_WHILE_LOCKED = ['/app', '/app/notifications', '/app/settings'];

export const isOpenWhileLocked = (path: string): boolean => OPEN_WHILE_LOCKED.includes(path.replace(/\/+$/, '') || '/');
