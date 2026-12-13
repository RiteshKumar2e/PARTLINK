import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError, badRequest } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { CATEGORIES, CATEGORY_KEYS } from './categories.js';
import { MAX_IMPORT_ROWS, type Mapping, type RawRow } from './import.service.js';

/**
 * Reads photos of a paper stock register (handwritten or printed) and turns them into the same
 * { headers, rows } shape a spreadsheet upload produces, so the normal map → validate → import
 * flow (and its error report) applies unchanged. Nothing is saved until the user imports.
 */

export const MAX_SCAN_PAGES = 5;

const client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 100_000, maxRetries: 1 }) : null;
export const registerScanEnabled = () => client !== null;

const ScanRow = z.object({
  name: z.string().describe('Part name / description as written'),
  category: z.enum(CATEGORY_KEYS).describe('Best-fitting category key'),
  condition: z.enum(['new', 'used', 'refurbished']).describe('Use "new" when the register does not say'),
  quantity: z.string().describe('Quantity on hand as digits only, "" if not written'),
  manufacturer: z.string().describe('Brand / make, "" if not written'),
  partNumber: z.string().describe('Part or model code exactly as written, "" if none'),
  unit: z.string().describe('Unit such as pcs, m, kg, "" if not written'),
  price: z.string().describe('Unit price as digits only, "" if not written'),
  storageLocation: z.string().describe('Rack / bin / shelf, "" if not written'),
  remarks: z.string().describe('Any remark on the line, "" if none'),
  unclear: z.boolean().describe('true if any value on this line was hard to read and is a guess'),
});

const ScanResult = z.object({
  rows: z.array(ScanRow),
  notes: z.string().describe('One short sentence for the user about anything skipped or unreadable, "" if nothing'),
});

const SYSTEM = `You transcribe photos of paper stock registers from Indian factories, dealers and repair shops into structured rows.
Rules:
- One output row per stock line. Skip headings, totals, signatures, dates-only lines and struck-out lines.
- Copy part numbers and names exactly as written; do not invent values. Leave a field "" when it is not on the page.
- Quantities and prices: digits only (convert "1,200" to "1200"; drop currency symbols).
- When a register shows running balances (in / out / balance), the quantity is the latest balance.
- Mixed Hindi, Marathi or English is fine; write names in English letters.
- Pick the category from: ${CATEGORIES.map((c) => `${c.key} (${c.label})`).join(', ')}.
- Set unclear = true for a row if you had to guess any of its values.`;

/** Columns in the order the mapping screen shows them; each maps to one PARTLINK import field. */
const COLUMNS = [
  ['name', 'Part name'],
  ['category', 'Category'],
  ['condition', 'Condition'],
  ['quantity', 'Quantity'],
  ['manufacturer', 'Manufacturer'],
  ['partNumber', 'Part number'],
  ['unit', 'Unit'],
  ['price', 'Unit price'],
  ['storageLocation', 'Storage location'],
  ['remarks', 'Condition notes'],
] as const;

const SCAN_MAPPING: Mapping = {
  name: 'Part name',
  category: 'Category',
  condition: 'Condition',
  quantity: 'Quantity',
  manufacturer: 'Manufacturer',
  partNumber: 'Part number',
  unit: 'Unit',
  price: 'Unit price',
  storageLocation: 'Storage location',
  conditionNotes: 'Condition notes',
};

type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
function sniff(buf: Buffer): ImageMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 4 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function scanRegister(pages: Buffer[]) {
  if (!client) {
    throw new AppError('INTERNAL', 'Reading register photos is not set up on this server yet. Upload a CSV or Excel file instead.');
  }
  if (pages.length === 0) throw badRequest('Attach at least one photo of the register.');
  const images = pages.map((buf, i) => {
    const mime = sniff(buf);
    if (!mime) throw new AppError('UNSUPPORTED_MEDIA', `Photo ${i + 1} is not a JPEG, PNG or WebP image.`);
    return { type: 'image' as const, source: { type: 'base64' as const, media_type: mime, data: buf.toString('base64') } };
  });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(ScanResult) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [...images, { type: 'text', text: `Transcribe every stock line on ${pages.length === 1 ? 'this page' : `these ${pages.length} pages`}.` }],
        },
      ],
    });
  } catch (err) {
    logger.error({ err }, 'register scan request failed');
    if (err instanceof Anthropic.RateLimitError) throw new AppError('INTERNAL', 'The photo reader is busy. Try again in a minute.');
    throw new AppError('INTERNAL', 'We could not read the photo right now. Try again, or upload a CSV or Excel file.');
  }

  if (response.stop_reason === 'refusal') throw badRequest('This photo could not be read. Try a clearer photo of the register page.');
  if (response.stop_reason === 'max_tokens') throw badRequest('Too many lines in one go. Scan fewer pages at a time.');
  const out = response.parsed_output;
  if (!out) throw new AppError('INTERNAL', 'We could not read the photo right now. Try again, or upload a CSV or Excel file.');
  if (out.rows.length === 0) throw badRequest(out.notes || 'No stock lines were found in the photo. Try a clearer, flatter photo of the page.');
  if (out.rows.length > MAX_IMPORT_ROWS) throw badRequest(`Scans are limited to ${MAX_IMPORT_ROWS} rows per import.`);

  return scanToImport(out);
}

/** Turns the reader's output into spreadsheet-shaped rows plus a ready mapping for the import flow. */
export function scanToImport(out: z.infer<typeof ScanResult>) {
  const headers = COLUMNS.map(([, label]) => label);
  const rows: RawRow[] = out.rows.map((r) => Object.fromEntries(COLUMNS.map(([key, label]) => [label, r[key]])));
  // Row numbers in the validation report start at 2 (row 1 is the header), so match that here.
  const unclearRows = out.rows.flatMap((r, i) => (r.unclear ? [i + 2] : []));
  return { headers, rows, suggestedMapping: SCAN_MAPPING, unclearRows, notes: out.notes };
}
