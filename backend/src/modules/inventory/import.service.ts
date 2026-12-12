import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { inventoryItems } from '../../db/schema.js';
import { badRequest } from '../../lib/errors.js';
import { normalizePartNumber } from '../matching/normalize.js';
import { recordAudit } from '../audit/audit.service.js';
import { itemInputSchema, type ItemInput } from './inventory.schemas.js';
import { resolveCategory } from './categories.js';
import { buildItemValues, deriveStatus, replaceSpecs, toMinor, type Actor } from './inventory.service.js';
import { normalizeManufacturer } from '../matching/normalize.js';

export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_FIELDS = [
  { key: 'name', label: 'Part name', required: true, synonyms: ['name', 'part name', 'description', 'item', 'item name', 'product'] },
  { key: 'category', label: 'Category', required: true, synonyms: ['category', 'type', 'group', 'part type'] },
  { key: 'condition', label: 'Condition', required: true, synonyms: ['condition', 'state'] },
  { key: 'quantity', label: 'Quantity', required: true, synonyms: ['quantity', 'qty', 'stock', 'on hand', 'available', 'quantity available'] },
  { key: 'manufacturer', label: 'Manufacturer', required: false, synonyms: ['manufacturer', 'brand', 'make', 'mfr', 'oem'] },
  { key: 'partNumber', label: 'Part number', required: false, synonyms: ['part number', 'part no', 'part #', 'pn', 'mpn', 'manufacturer part number'] },
  { key: 'modelNumber', label: 'Model', required: false, synonyms: ['model', 'model number', 'model no'] },
  { key: 'sku', label: 'Internal SKU', required: false, synonyms: ['sku', 'internal code', 'item code', 'material code'] },
  { key: 'minOrderQuantity', label: 'Minimum order qty', required: false, synonyms: ['moq', 'min order', 'minimum order quantity', 'min qty'] },
  { key: 'unit', label: 'Unit', required: false, synonyms: ['unit', 'uom', 'unit of measure'] },
  { key: 'price', label: 'Unit price', required: false, synonyms: ['price', 'unit price', 'rate', 'cost'] },
  { key: 'currency', label: 'Currency', required: false, synonyms: ['currency', 'curr'] },
  { key: 'storageLocation', label: 'Storage location', required: false, synonyms: ['location', 'bin', 'storage location', 'warehouse'] },
  { key: 'conditionNotes', label: 'Condition notes', required: false, synonyms: ['condition notes', 'condition details', 'remarks'] },
  { key: 'specs', label: 'Specifications', required: false, synonyms: ['specs', 'specifications', 'technical specifications', 'attributes'] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]['key'];
export type Mapping = Partial<Record<ImportFieldKey, string>>;
export type RawRow = Record<string, string>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim();

export async function parseFile(buffer: Buffer, fileName: string): Promise<{ headers: string[]; rows: RawRow[] }> {
  const lower = fileName.toLowerCase();
  let headers: string[] = [];
  let rows: RawRow[] = [];

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const text = buffer.toString('utf8').replace(/^﻿/, '');
    const parsed = Papa.parse<RawRow>(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
    headers = (parsed.meta.fields ?? []).filter(Boolean);
    rows = parsed.data;
  } else if (lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw badRequest('The spreadsheet could not be read. Save it as .xlsx or .csv and try again.');
    }
    const sheet = wb.worksheets[0];
    if (!sheet) throw badRequest('The workbook has no worksheets.');
    const headerRow = sheet.getRow(1);
    const cols: { idx: number; name: string }[] = [];
    headerRow.eachCell((cell, idx) => {
      const name = cell.text.trim();
      if (name) cols.push({ idx, name });
    });
    headers = cols.map((c) => c.name);
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const rec: RawRow = {};
      let any = false;
      for (const c of cols) {
        const v = row.getCell(c.idx).text.trim();
        rec[c.name] = v;
        if (v) any = true;
      }
      if (any) rows.push(rec);
    });
  } else {
    throw badRequest('Upload a .csv or .xlsx file.');
  }

  if (headers.length === 0) throw badRequest('No column headers found in the first row.');
  if (rows.length === 0) throw badRequest('The file contains no data rows.');
  if (rows.length > MAX_IMPORT_ROWS) throw badRequest(`Files are limited to ${MAX_IMPORT_ROWS} rows per import. Split the file and import in batches.`);
  return { headers, rows };
}

export function suggestMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<string>();
  for (const field of IMPORT_FIELDS) {
    const hit = headers.find((h) => !used.has(h) && (field.synonyms as readonly string[]).includes(norm(h)));
    if (hit) {
      mapping[field.key] = hit;
      used.add(hit);
    }
  }
  return mapping;
}

/** "Bore=25 mm; OD=52 mm; Seal=2RS" → spec inputs. Also accepts ":" as separator. */
export function parseSpecCell(cell: string): { label: string; value: string }[] {
  return cell
    .split(/[;|\n]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = /^([^=:]+)[=:](.+)$/.exec(p);
      return m ? { label: m[1]!.trim(), value: m[2]!.trim() } : null;
    })
    .filter((x): x is { label: string; value: string } => x !== null);
}

const CONDITION_MAP: Record<string, 'new' | 'used' | 'refurbished'> = {
  new: 'new',
  unused: 'new',
  'new old stock': 'new',
  nos: 'new',
  used: 'used',
  'second hand': 'used',
  refurbished: 'refurbished',
  reconditioned: 'refurbished',
  remanufactured: 'refurbished',
  overhauled: 'refurbished',
};

export interface RowError {
  row: number;
  field: string;
  message: string;
}

export function validateRows(rows: RawRow[], mapping: Mapping, defaults: { currency: string }) {
  const errors: RowError[] = [];
  const valid: { row: number; input: ItemInput }[] = [];
  const missing = IMPORT_FIELDS.filter((f) => f.required && !mapping[f.key]);
  if (missing.length) {
    throw badRequest(`Map the required columns: ${missing.map((f) => f.label).join(', ')}.`);
  }
  const get = (r: RawRow, k: ImportFieldKey) => {
    const col = mapping[k];
    return col ? (r[col] ?? '').toString().trim() : '';
  };

  rows.forEach((r, i) => {
    const rowNo = i + 2; // header is row 1
    const rowErrors: RowError[] = [];
    const categoryRaw = get(r, 'category');
    const category = categoryRaw ? resolveCategory(categoryRaw) : null;
    if (!category) rowErrors.push({ row: rowNo, field: 'category', message: categoryRaw ? `Unknown category "${categoryRaw}"` : 'Category is required' });
    const condRaw = get(r, 'condition').toLowerCase();
    const condition = CONDITION_MAP[condRaw];
    if (!condition) rowErrors.push({ row: rowNo, field: 'condition', message: condRaw ? `Unknown condition "${condRaw}" (use New, Used or Refurbished)` : 'Condition is required' });
    const qtyRaw = get(r, 'quantity').replace(/,/g, '');
    const priceRaw = get(r, 'price').replace(/[, ]/g, '').replace(/^[^\d.]+/, '');
    const specs = parseSpecCell(get(r, 'specs'));
    if (get(r, 'specs') && specs.length === 0) {
      rowErrors.push({ row: rowNo, field: 'specs', message: 'Specifications must look like "Bore=25 mm; OD=52 mm"' });
    }

    const candidate = {
      name: get(r, 'name'),
      category: category ?? undefined,
      condition,
      quantityAvailable: qtyRaw === '' ? undefined : qtyRaw,
      manufacturer: get(r, 'manufacturer') || null,
      partNumber: get(r, 'partNumber') || null,
      modelNumber: get(r, 'modelNumber') || null,
      sku: get(r, 'sku') || null,
      minOrderQuantity: get(r, 'minOrderQuantity') || undefined,
      unit: get(r, 'unit') || undefined,
      price: priceRaw === '' ? null : priceRaw,
      currency: get(r, 'currency') || defaults.currency,
      storageLocation: get(r, 'storageLocation') || null,
      conditionNotes: get(r, 'conditionNotes') || null,
      specs,
    };
    const parsed = itemInputSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? 'row');
        if (rowErrors.some((e) => e.field === field)) continue;
        rowErrors.push({ row: rowNo, field: field === 'quantityAvailable' ? 'quantity' : field, message: friendly(field, issue) });
      }
    }
    if (rowErrors.length || !parsed.success) errors.push(...rowErrors);
    else valid.push({ row: rowNo, input: parsed.data });
  });

  return { valid, errors, totalRows: rows.length, invalidRows: new Set(errors.map((e) => e.row)).size };
}

function friendly(field: string, issue: z.core.$ZodIssue): string {
  if (field === 'quantityAvailable') return 'Quantity must be a whole number of 0 or more';
  if (field === 'price') return 'Price must be a positive number';
  if (field === 'name') return 'Part name is required (2–160 characters)';
  if (field === 'currency') return 'Currency must be a 3-letter code such as INR or USD';
  return issue.message;
}

/**
 * Commits valid rows in one transaction. Rows with a part number that already exists in the
 * organization's inventory (same part number and condition) update that listing instead of
 * creating a duplicate.
 */
export async function commitImport(valid: { row: number; input: ItemInput }[], actor: Actor) {
  let created = 0;
  let updated = 0;
  await db.transaction(async (tx) => {
    for (const { input } of valid) {
      const pn = normalizePartNumber(input.partNumber);
      const existing = pn
        ? await tx.query.inventoryItems.findFirst({
            where: and(
              eq(inventoryItems.organizationId, actor.orgId),
              eq(inventoryItems.partNumberNormalized, pn),
              eq(inventoryItems.condition, input.condition),
              isNull(inventoryItems.archivedAt),
            ),
          })
        : undefined;
      if (existing) {
        const quantityAvailable = Math.max(input.quantityAvailable, existing.quantityReserved);
        const lastVerifiedAt = input.confirmStock ? new Date() : existing.lastVerifiedAt;
        await tx
          .update(inventoryItems)
          .set({
            name: input.name,
            manufacturer: input.manufacturer,
            manufacturerNormalized: normalizeManufacturer(input.manufacturer),
            category: input.category,
            quantityAvailable,
            minOrderQuantity: input.minOrderQuantity,
            unit: input.unit,
            priceMinor: toMinor(input.price),
            currency: input.currency,
            storageLocation: input.storageLocation ?? existing.storageLocation,
            conditionNotes: input.conditionNotes ?? existing.conditionNotes,
            lastVerifiedAt,
            status: deriveStatus({ quantityAvailable, quantityReserved: existing.quantityReserved, lastVerifiedAt }),
            updatedAt: new Date(),
          })
          .where(eq(inventoryItems.id, existing.id));
        if (input.specs.length) await replaceSpecs(tx, existing.id, input.specs);
        updated++;
      } else {
        const values = buildItemValues(input, actor);
        await tx.insert(inventoryItems).values(values);
        await replaceSpecs(tx, values.id, input.specs);
        created++;
      }
    }
    await recordAudit(tx, {
      actorUserId: actor.userId,
      actorOrgId: actor.orgId,
      action: 'inventory.imported',
      entityType: 'organization',
      entityId: actor.orgId,
      summary: `Bulk import: ${created} created, ${updated} updated`,
      metadata: { created, updated },
    });
  });
  return { created, updated };
}
