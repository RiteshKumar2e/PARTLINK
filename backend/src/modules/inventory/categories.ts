export const CATEGORIES = [
  { key: 'bearings', label: 'Bearings' },
  { key: 'belts_chains', label: 'Belts & chains' },
  { key: 'motors_drives', label: 'Motors & drives' },
  { key: 'sensors', label: 'Sensors & switches' },
  { key: 'valves', label: 'Valves' },
  { key: 'pumps', label: 'Pumps' },
  { key: 'pneumatics', label: 'Pneumatics' },
  { key: 'hydraulics', label: 'Hydraulics' },
  { key: 'seals_gaskets', label: 'Seals & gaskets' },
  { key: 'gears_couplings', label: 'Gears & couplings' },
  { key: 'electrical', label: 'Electrical & controls' },
  { key: 'filters', label: 'Filters' },
  { key: 'fasteners', label: 'Fasteners' },
  { key: 'other', label: 'Other' },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]['key'];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];

/** Accepts a key or label in any case ("Bearings", "bearings", "Belts & Chains"). */
export function resolveCategory(raw: string): CategoryKey | null {
  const v = raw.trim().toLowerCase();
  const hit = CATEGORIES.find((c) => c.key === v || c.label.toLowerCase() === v || c.key.replace('_', ' ') === v);
  if (hit) return hit.key;
  const partial = CATEGORIES.find((c) => c.label.toLowerCase().split(/[ &]+/).some((w) => w.length > 3 && v.startsWith(w.replace(/s$/, ''))));
  return partial?.key ?? null;
}
