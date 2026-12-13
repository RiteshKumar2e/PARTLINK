import type { Me } from '../api/types';

/**
 * An account is locked until its email address is verified. Mirrors isAccessLocked on the server,
 * which enforces it. Platform administrators are never locked.
 */
export const isLocked = (me: Me): boolean => me.organization.type !== 'platform' && !me.user.emailVerified;

/** Pages a locked account can still open. */
export const OPEN_WHILE_LOCKED = ['/app', '/app/notifications', '/app/settings'];

export const isOpenWhileLocked = (path: string): boolean => OPEN_WHILE_LOCKED.includes(path.replace(/\/+$/, '') || '/');
