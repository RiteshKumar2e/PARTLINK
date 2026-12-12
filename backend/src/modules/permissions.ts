import type { OrgType } from '../db/schema.js';

/**
 * Capability matrix by organization type. Checked server-side on every route;
 * the frontend reads the same list (via /auth/me) only to shape navigation.
 */
export const PERMISSIONS = {
  'inventory.manage': ['factory', 'supplier', 'repair_shop'],
  'parts.search': ['factory', 'supplier', 'repair_shop'],
  'requests.create': ['factory'],
  'requests.respond': ['factory', 'supplier', 'repair_shop'],
  'quotations.submit': ['factory', 'supplier', 'repair_shop'],
  'network.view': ['factory', 'supplier', 'repair_shop', 'platform'],
  'analytics.view': ['factory', 'supplier', 'repair_shop'],
  'listings.report': ['factory', 'supplier', 'repair_shop'],
  'admin.access': ['platform'],
} as const satisfies Record<string, readonly OrgType[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(type: OrgType, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly OrgType[]).includes(type);
}

export function permissionsFor(type: OrgType): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(type, p));
}
