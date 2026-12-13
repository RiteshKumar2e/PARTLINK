import { Router } from 'express';
import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { inventoryImages, inventoryItems, listingReports } from '../../db/schema.js';
import { auth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { uploadLimiter } from '../../middleware/rateLimit.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { noContent, ok, paged } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { recordAudit } from '../audit/audit.service.js';
import { CATEGORIES } from './categories.js';
import { itemInputSchema, itemUpdateSchema, listQuerySchema, reportSchema, currencySchema } from './inventory.schemas.js';
import * as svc from './inventory.service.js';
import { IMPORT_FIELDS, MAX_IMPORT_ROWS, commitImport, parseFile, suggestMapping, validateRows } from './import.service.js';
import { deleteImageFile, imageUpload, prepareImage, spreadsheetUpload } from './images.js';
import { MAX_SCAN_PAGES, registerScanEnabled, scanRegister } from './register-scan.js';
import multer from 'multer';

export const inventoryRouter = Router();
inventoryRouter.use(requireAuth);

const MAX_IMAGES = 6;
const actorOf = (req: Parameters<typeof auth>[0]) => ({ userId: auth(req).user.id, orgId: auth(req).org.id });

inventoryRouter.get('/categories', (_req, res) => ok(res, CATEGORIES));

/* ------------------------------- Own inventory ------------------------------ */

inventoryRouter.get('/', requirePermission('inventory.manage'), async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  const { items, total } = await svc.listOwnItems(auth(req).org.id, q);
  paged(res, items, { page: q.page, pageSize: q.pageSize, total });
});

inventoryRouter.get('/summary', requirePermission('inventory.manage'), async (req, res) => {
  ok(res, await svc.inventorySummary(auth(req).org.id));
});

inventoryRouter.post('/', requirePermission('inventory.manage'), async (req, res) => {
  const input = parse(itemInputSchema, req.body);
  ok(res, await svc.createItem(input, actorOf(req)), 201);
});

/* ------------------------------- Bulk import -------------------------------- */

const rowsSchema = z.array(z.record(z.string(), z.string().max(2000))).min(1).max(MAX_IMPORT_ROWS);
const mappingSchema = z.record(z.string(), z.string().max(200));
const importBody = z.object({
  rows: rowsSchema,
  mapping: mappingSchema,
  defaultCurrency: currencySchema.default('INR'),
  confirmStock: z.boolean().default(false),
});

inventoryRouter.get('/import/fields', requirePermission('inventory.manage'), (_req, res) =>
  ok(res, { fields: IMPORT_FIELDS.map(({ synonyms: _s, ...f }) => f), maxRows: MAX_IMPORT_ROWS, scanEnabled: registerScanEnabled(), maxScanPages: MAX_SCAN_PAGES }),
);

inventoryRouter.post(
  '/import/parse',
  requirePermission('inventory.manage'),
  uploadLimiter,
  spreadsheetUpload.single('file'),
  async (req, res) => {
    if (!req.file) throw badRequest('Attach a .csv or .xlsx file in the "file" field.');
    const { headers, rows } = await parseFile(req.file.buffer, req.file.originalname);
    ok(res, { fileName: req.file.originalname, headers, rows, suggestedMapping: suggestMapping(headers) });
  },
);

const registerPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: MAX_SCAN_PAGES },
});

/** Photos of a paper stock register → rows for the same mapping/validation flow as a spreadsheet. */
inventoryRouter.post(
  '/import/scan',
  requirePermission('inventory.manage'),
  uploadLimiter,
  registerPhotoUpload.array('photos', MAX_SCAN_PAGES),
  async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const result = await scanRegister(files.map((f) => f.buffer));
    const fileName = files.length === 1 ? 'Register photo' : `Register photos (${files.length} pages)`;
    ok(res, { fileName, ...result });
  },
);

inventoryRouter.post('/import/validate', requirePermission('inventory.manage'), async (req, res) => {
  const body = parse(importBody, req.body);
  const result = validateRows(body.rows, body.mapping, { currency: body.defaultCurrency });
  ok(res, {
    totalRows: result.totalRows,
    validRows: result.valid.length,
    invalidRows: result.invalidRows,
    errors: result.errors.slice(0, 500),
    preview: result.valid.slice(0, 10).map((v) => ({ row: v.row, ...v.input })),
  });
});

inventoryRouter.post('/import/commit', requirePermission('inventory.manage'), async (req, res) => {
  const body = parse(importBody, req.body);
  const result = validateRows(body.rows, body.mapping, { currency: body.defaultCurrency });
  if (result.valid.length === 0) throw badRequest('No valid rows to import.', { errors: result.errors.slice(0, 100) });
  const rows = result.valid.map((v) => ({ ...v, input: { ...v.input, confirmStock: body.confirmStock } }));
  const summary = await commitImport(rows, actorOf(req));
  ok(res, { ...summary, skipped: result.invalidRows, errors: result.errors.slice(0, 500) }, 201);
});

/* ------------------------------- Single item -------------------------------- */

/** Own items return full detail; network listings of other orgs return the public view. */
inventoryRouter.get('/:id', async (req, res) => {
  ok(res, await svc.getNetworkItem(req.params.id, auth(req).org.id));
});

inventoryRouter.patch('/:id', requirePermission('inventory.manage'), async (req, res) => {
  const input = parse(itemUpdateSchema, req.body);
  ok(res, await svc.updateItem(req.params.id, input, actorOf(req)));
});

inventoryRouter.post('/:id/verify', requirePermission('inventory.manage'), async (req, res) => {
  ok(res, await svc.updateItem(req.params.id, { confirmStock: true }, actorOf(req)));
});

inventoryRouter.delete('/:id', requirePermission('inventory.manage'), async (req, res) => {
  await svc.archiveItem(req.params.id, actorOf(req));
  noContent(res);
});

inventoryRouter.post(
  '/:id/images',
  requirePermission('inventory.manage'),
  uploadLimiter,
  imageUpload.single('image'),
  async (req, res) => {
    const a = actorOf(req);
    await svc.getOwnItem(req.params.id, a.orgId); // ownership check
    if (!req.file) throw badRequest('Attach an image in the "image" field.');
    const [existing] = await db.select({ n: count() }).from(inventoryImages).where(eq(inventoryImages.itemId, req.params.id));
    if ((existing?.n ?? 0) >= MAX_IMAGES) throw conflict(`A listing can have at most ${MAX_IMAGES} images.`);
    const stored = prepareImage(req.file.buffer);
    await db.insert(inventoryImages).values({
      id: newId(),
      itemId: req.params.id,
      fileName: stored.fileName,
      mimeType: stored.mime,
      sizeBytes: stored.size,
      data: req.file.buffer,
    });
    ok(res, await svc.getOwnItem(req.params.id, a.orgId), 201);
  },
);

inventoryRouter.delete('/:id/images/:imageId', requirePermission('inventory.manage'), async (req, res) => {
  const a = actorOf(req);
  await svc.getOwnItem(req.params.id, a.orgId);
  const img = await db.query.inventoryImages.findFirst({
    where: and(eq(inventoryImages.id, req.params.imageId), eq(inventoryImages.itemId, req.params.id)),
  });
  if (!img) throw notFound('Image');
  await db.delete(inventoryImages).where(eq(inventoryImages.id, img.id));
  await deleteImageFile(img.fileName);
  noContent(res);
});

inventoryRouter.post('/:id/report', requirePermission('listings.report'), async (req, res) => {
  const body = parse(reportSchema, req.body);
  const a = actorOf(req);
  const item = await db.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, req.params.id) });
  if (!item || item.visibility !== 'network') throw notFound('Inventory item');
  if (item.organizationId === a.orgId) throw badRequest('You cannot report your own listing.');
  const id = newId();
  await db.transaction(async (tx) => {
    await tx.insert(listingReports).values({
      id,
      inventoryItemId: item.id,
      reporterOrgId: a.orgId,
      reporterUserId: a.userId,
      reason: body.reason,
      details: body.details,
    });
    await recordAudit(tx, {
      actorUserId: a.userId,
      actorOrgId: a.orgId,
      action: 'listing.reported',
      entityType: 'inventory_item',
      entityId: item.id,
      summary: `Reported: ${body.reason.replace(/_/g, ' ')}`,
    });
  });
  ok(res, { id }, 201);
});
