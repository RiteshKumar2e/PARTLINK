/**
 * Part-number normalization: case-folded, punctuation and whitespace removed.
 * "6205-2RS", "6205 2rs" and "6205.2RS" all normalize to "62052RS".
 * We deliberately do NOT strip suffixes: "6205" and "6205-2RS" are different parts.
 */
export function normalizePartNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return n.length ? n : null;
}

const COMPANY_SUFFIXES = /\b(gmbh|ag|inc|incorporated|ltd|limited|llc|plc|co|corp|corporation|company|pvt|private|sa|spa|bv|kg|group)\b/g;

export function normalizeManufacturer(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = raw
    .toLowerCase()
    .replace(/[.,&]/g, ' ')
    .replace(COMPANY_SUFFIXES, ' ')
    .replace(/[^a-z0-9]/g, '');
  return n.length ? n : null;
}

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'of', 'a', 'an', 'to', 'in', 'type', 'part', 'parts']);

export function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9.]+/)
        .map((t) => t.replace(/^\.+|\.+$/g, ''))
        .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
    ),
  ];
}

/** Share of query tokens present in the candidate text (0–1). Handles simple plurals. */
export function tokenCoverage(queryTokens: string[], candidateText: string): number {
  if (queryTokens.length === 0) return 0;
  const cand = new Set(tokenize(candidateText).flatMap((t) => [t, t.replace(/s$/, '')]));
  const hits = queryTokens.filter((t) => cand.has(t) || cand.has(t.replace(/s$/, ''))).length;
  return hits / queryTokens.length;
}

/** True when the string plausibly is a part/model number rather than a description. */
export function looksLikePartNumber(text: string): boolean {
  const t = text.trim();
  return /\d/.test(t) && !/\s{2,}/.test(t) && t.split(/\s+/).length <= 2 && t.length >= 3;
}
