/**
 * Technical specification model.
 *
 * Specs are stored as (key, value, unit). Keys are normalized through an alias table so that
 * "Bore", "ID" and "Inner diameter" compare as the same property. Numeric values with a known
 * unit are converted to a canonical unit per physical quantity (mm, V, W, bar …), which makes
 * "1 in" and "25.4 mm" comparable. Anything we cannot interpret is compared conservatively:
 * the result is "unknown", never a silent match.
 */

const KEY_ALIASES: Record<string, string[]> = {
  bore_diameter: ['bore', 'bore diameter', 'bore dia', 'inner diameter', 'inside diameter', 'id', 'inner dia'],
  outer_diameter: ['outer diameter', 'outside diameter', 'od', 'outer dia'],
  width: ['width', 'w', 'thickness', 'b'],
  length: ['length', 'l', 'overall length'],
  height: ['height', 'h'],
  shaft_diameter: ['shaft', 'shaft diameter', 'shaft dia'],
  voltage: ['voltage', 'rated voltage', 'supply voltage', 'v', 'operating voltage'],
  power: ['power', 'rated power', 'output power', 'motor power'],
  current: ['current', 'rated current', 'amperage'],
  speed: ['speed', 'rpm', 'rated speed', 'max speed'],
  pressure: ['pressure', 'max pressure', 'working pressure', 'rated pressure', 'operating pressure'],
  flow_rate: ['flow', 'flow rate', 'capacity'],
  max_temperature: ['max temperature', 'maximum temperature', 'temperature rating', 'max temp'],
  sensing_range: ['sensing range', 'sensing distance', 'range'],
  thread: ['thread', 'thread size'],
  port_size: ['port size', 'connection size', 'port', 'connection'],
  seal_type: ['seal', 'seal type', 'shield', 'closure'],
  material: ['material', 'body material'],
  belt_profile: ['belt profile', 'profile', 'section'],
  pitch: ['pitch'],
  teeth: ['teeth', 'number of teeth', 'tooth count'],
  frequency: ['frequency', 'hz'],
  ip_rating: ['ip rating', 'protection', 'ingress protection', 'ip'],
  output_type: ['output', 'output type', 'switching output'],
  frame_size: ['frame', 'frame size'],
  poles: ['poles', 'pole count', 'number of poles'],
  phase: ['phase', 'phases'],
  mounting: ['mounting', 'mount', 'mounting type'],
  module: ['module', 'gear module'],
  torque: ['torque', 'rated torque'],
};

const ALIAS_LOOKUP = new Map<string, string>();
for (const [key, aliases] of Object.entries(KEY_ALIASES)) {
  ALIAS_LOOKUP.set(key.replace(/_/g, ' '), key);
  for (const a of aliases) ALIAS_LOOKUP.set(a, key);
}

export function normalizeSpecKey(label: string): string {
  const cleaned = label
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return ALIAS_LOOKUP.get(cleaned) ?? cleaned.replace(/ /g, '_');
}

interface UnitDef {
  quantity: string;
  canonical: string;
  factor: number;
}

const UNITS: Record<string, UnitDef> = {};
const def = (quantity: string, canonical: string, entries: Record<string, number>) => {
  for (const [u, factor] of Object.entries(entries)) UNITS[u] = { quantity, canonical, factor };
};
def('length', 'mm', { mm: 1, cm: 10, m: 1000, um: 0.001, µm: 0.001, in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4 });
def('voltage', 'V', { v: 1, vac: 1, vdc: 1, kv: 1000, mv: 0.001 });
def('power', 'W', { w: 1, kw: 1000, hp: 745.7, mw: 1_000_000 });
def('current', 'A', { a: 1, ma: 0.001 });
def('speed', 'rpm', { rpm: 1, 'r/min': 1, 'rev/min': 1, 'min-1': 1 });
def('pressure', 'bar', { bar: 1, psi: 0.0689476, kpa: 0.01, mpa: 10, pa: 0.00001 });
def('flow', 'L/min', { 'l/min': 1, lpm: 1, 'm3/h': 16.6667, 'm³/h': 16.6667, gpm: 3.78541 });
def('temperature', '°C', { '°c': 1, c: 1, degc: 1 });
def('frequency', 'Hz', { hz: 1, khz: 1000 });
def('mass', 'kg', { kg: 1, g: 0.001 });
def('torque', 'Nm', { nm: 1, 'n·m': 1, 'n.m': 1, knm: 1000 });

/** Voltage values that carry AC/DC must not be compared across current types. */
function currentType(unit: string | null): 'ac' | 'dc' | null {
  if (!unit) return null;
  const u = unit.toLowerCase();
  if (u.endsWith('ac')) return 'ac';
  if (u.endsWith('dc')) return 'dc';
  return null;
}

export interface SpecInput {
  label: string;
  value: string;
  unit?: string | null;
  tolerance?: number | null;
}

export interface NormalizedSpec {
  key: string;
  label: string;
  valueText: string;
  valueNum: number | null;
  unit: string | null;
  canonicalValue: number | null;
  canonicalUnit: string | null;
  tolerance: number | null;
}

const NUM_WITH_UNIT = /^(-?\d+(?:[.,]\d+)?)\s*([a-zA-Zµ°"³/.\-·0-9]*)$/;

export function normalizeSpec(input: SpecInput): NormalizedSpec {
  const label = input.label.trim();
  const valueText = input.value.trim();
  let unit = input.unit?.trim() || null;
  let valueNum: number | null = null;

  const m = NUM_WITH_UNIT.exec(valueText);
  if (m) {
    const trailing = m[2] ?? '';
    // Only read "25 mm" as a number + unit when the unit is recognised. Codes such as "2RS",
    // "2Z" or "132S" are identifiers, not quantities, and must be compared as text.
    if (trailing === '' || UNITS[trailing.toLowerCase()]) {
      valueNum = Number(m[1]!.replace(',', '.'));
      if (!unit && trailing) unit = trailing;
    } else if (unit && trailing && trailing.toLowerCase() === unit.toLowerCase()) {
      valueNum = Number(m[1]!.replace(',', '.'));
    }
  }

  let canonicalValue: number | null = null;
  let canonicalUnit: string | null = null;
  if (valueNum !== null && unit) {
    const u = UNITS[unit.toLowerCase()];
    if (u) {
      canonicalValue = round(valueNum * u.factor);
      canonicalUnit = u.canonical + (currentType(unit) ? ` ${currentType(unit)!.toUpperCase()}` : '');
    }
  } else if (valueNum !== null && !unit) {
    // Unitless counts (teeth, poles, phase) are directly comparable.
    canonicalValue = valueNum;
    canonicalUnit = '';
  }

  const tolerance =
    input.tolerance != null && unit && UNITS[unit.toLowerCase()]
      ? round(input.tolerance * UNITS[unit.toLowerCase()]!.factor)
      : (input.tolerance ?? null);

  return { key: normalizeSpecKey(label), label, valueText, valueNum, unit, canonicalValue, canonicalUnit, tolerance };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export type SpecResult = 'match' | 'conflict' | 'unknown' | 'missing';

export interface SpecComparison {
  key: string;
  label: string;
  required: string;
  listed: string | null;
  result: SpecResult;
  note?: string;
}

const textNorm = (s: string) => s.toLowerCase().replace(/[\s\-_.]/g, '');
const fmt = (s: Pick<NormalizedSpec, 'valueText' | 'unit' | 'valueNum'>) =>
  s.valueNum !== null && s.unit && !s.valueText.toLowerCase().endsWith(s.unit.toLowerCase())
    ? `${s.valueText} ${s.unit}`
    : s.valueText;

/** Compares a required spec against what a listing states. Never guesses a match. */
export function compareSpec(
  required: NormalizedSpec,
  listed: Pick<NormalizedSpec, 'key' | 'valueText' | 'valueNum' | 'unit' | 'canonicalValue' | 'canonicalUnit'> | undefined,
): SpecComparison {
  const base = { key: required.key, label: required.label, required: fmt(required) };
  if (!listed) return { ...base, listed: null, result: 'missing', note: 'Not stated by supplier' };
  const listedText = fmt(listed);

  if (required.canonicalValue !== null && listed.canonicalValue !== null) {
    if (required.canonicalUnit !== listed.canonicalUnit) {
      return { ...base, listed: listedText, result: 'unknown', note: 'Units not comparable' };
    }
    const tol = Math.abs(required.tolerance ?? 0);
    const diff = Math.abs(required.canonicalValue - listed.canonicalValue);
    if (diff <= tol + 1e-6) {
      return { ...base, listed: listedText, result: 'match', note: tol > 0 && diff > 0 ? 'Within tolerance' : undefined };
    }
    return { ...base, listed: listedText, result: 'conflict', note: `Outside ${tol > 0 ? 'tolerance' : 'exact requirement'}` };
  }

  if (required.valueNum !== null && listed.valueNum !== null) {
    // Numbers without interpretable units: only comparable when the unit strings agree.
    if ((required.unit ?? '').toLowerCase() === (listed.unit ?? '').toLowerCase()) {
      const tol = Math.abs(required.tolerance ?? 0);
      return Math.abs(required.valueNum - listed.valueNum) <= tol + 1e-6
        ? { ...base, listed: listedText, result: 'match' }
        : { ...base, listed: listedText, result: 'conflict' };
    }
    return { ...base, listed: listedText, result: 'unknown', note: 'Units not comparable' };
  }

  const a = textNorm(required.valueText);
  const b = textNorm(listed.valueText);
  if (a === b) return { ...base, listed: listedText, result: 'match' };
  if (a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a))) {
    return { ...base, listed: listedText, result: 'unknown', note: 'Partially similar — confirm with supplier' };
  }
  return { ...base, listed: listedText, result: 'conflict' };
}
