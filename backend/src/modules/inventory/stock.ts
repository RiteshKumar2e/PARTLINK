import { env } from '../../config/env.js';
import type { InventoryItem } from '../../db/schema.js';

export interface StockConfidence {
  level: 'confirmed' | 'aging' | 'unconfirmed';
  label: string;
  daysSinceVerification: number | null;
}

/**
 * Availability is only "confirmed" when the owner verified the stock count recently.
 * PARTLINK never upgrades stale or unverified records to confirmed availability.
 */
export function stockConfidence(item: Pick<InventoryItem, 'status' | 'lastVerifiedAt'>, at = new Date()): StockConfidence {
  if (item.status === 'pending_verification' || !item.lastVerifiedAt) {
    return { level: 'unconfirmed', label: 'Stock count pending verification', daysSinceVerification: null };
  }
  const days = Math.floor((at.getTime() - item.lastVerifiedAt.getTime()) / 86_400_000);
  const when = days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  if (days > env.STOCK_STALE_DAYS) {
    return { level: 'unconfirmed', label: `Stock last confirmed ${when} — ask supplier to reconfirm`, daysSinceVerification: days };
  }
  if (days > Math.floor(env.STOCK_STALE_DAYS / 2)) {
    return { level: 'aging', label: `Stock confirmed ${when}`, daysSinceVerification: days };
  }
  return { level: 'confirmed', label: `Stock confirmed ${when}`, daysSinceVerification: days };
}
