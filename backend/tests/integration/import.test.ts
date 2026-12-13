import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { registerOrg, setupDb } from './helpers.js';
import { parseSpecCell, suggestMapping } from '../../src/modules/inventory/import.service.js';
import { registerScanEnabled } from '../../src/modules/inventory/register-scan.js';

beforeAll(setupDb);

const CSV = [
  'Part Name,Brand,Part No,Category,Condition,Qty,Unit Price,Specifications',
  'Deep groove ball bearing,SKF,6205-2RS1,Bearings,New,25,455,"Bore=25 mm; OD=52 mm; Width=15 mm; Seal=2RS"',
  'V-belt,Gates,B52,belts & chains,new,"1,200",480,Profile=B',
  'Broken row,,X1,Spaceships,New,5,10,',
  'Negative qty,,X2,Bearings,Used,-3,10,',
  'Motor,ABB,M3BP,Motors & drives,Reconditioned,2,,',
].join('\n');

describe('CSV / XLSX inventory import', () => {
  it('suggests column mappings from common header names', () => {
    const m = suggestMapping(['Part Name', 'Brand', 'Part No', 'Category', 'Condition', 'Qty', 'Unit Price']);
    expect(m).toMatchObject({ name: 'Part Name', manufacturer: 'Brand', partNumber: 'Part No', quantity: 'Qty', price: 'Unit Price' });
  });

  it('parses spec cells', () => {
    expect(parseSpecCell('Bore=25 mm; OD: 52 mm | Seal=2RS')).toEqual([
      { label: 'Bore', value: '25 mm' },
      { label: 'OD', value: '52 mm' },
      { label: 'Seal', value: '2RS' },
    ]);
  });

  it('parses, validates with row-level errors, commits valid rows and upserts duplicates', async () => {
    const { agent } = await registerOrg('supplier');
    const parsed = await agent.post('/api/inventory/import/parse').attach('file', Buffer.from(CSV), 'stock.csv');
    expect(parsed.status).toBe(200);
    expect(parsed.body.data.rows).toHaveLength(5);
    const mapping = { ...parsed.body.data.suggestedMapping, specs: 'Specifications' };

    const validation = await agent.post('/api/inventory/import/validate').send({ rows: parsed.body.data.rows, mapping });
    expect(validation.status).toBe(200);
    expect(validation.body.data).toMatchObject({ totalRows: 5, validRows: 3, invalidRows: 2 });
    const errs = validation.body.data.errors as { row: number; field: string; message: string }[];
    expect(errs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 4, field: 'category' }),
        expect.objectContaining({ row: 5, field: 'quantity' }),
      ]),
    );

    const commit = await agent.post('/api/inventory/import/commit').send({ rows: parsed.body.data.rows, mapping, confirmStock: true });
    expect(commit.status).toBe(201);
    expect(commit.body.data).toMatchObject({ created: 3, updated: 0, skipped: 2 });

    const list = await agent.get('/api/inventory?q=6205');
    expect(list.body.data[0].specs).toHaveLength(4);
    expect(list.body.data[0].status).toBe('available');
    const belt = (await agent.get('/api/inventory?q=b52')).body.data[0];
    expect(belt.quantityAvailable).toBe(1200);

    // Re-import updates existing listings instead of duplicating them.
    const again = await agent.post('/api/inventory/import/commit').send({ rows: parsed.body.data.rows, mapping });
    expect(again.body.data).toMatchObject({ created: 0, updated: 3 });
  });

  it('requires mapping of required columns', async () => {
    const { agent } = await registerOrg('supplier');
    const res = await agent.post('/api/inventory/import/validate').send({ rows: [{ a: 'x' }], mapping: { name: 'a' } });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Category/);
  });

  it('reads .xlsx workbooks', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Stock');
    ws.addRow(['Name', 'Category', 'Condition', 'Quantity', 'MPN']);
    ws.addRow(['Solenoid valve', 'Valves', 'New', 7, 'SY5120']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const { agent } = await registerOrg('supplier');
    const parsed = await agent.post('/api/inventory/import/parse').attach('file', buf, 'stock.xlsx');
    expect(parsed.status).toBe(200);
    expect(parsed.body.data.headers).toEqual(['Name', 'Category', 'Condition', 'Quantity', 'MPN']);
    expect(parsed.body.data.rows[0]).toMatchObject({ Name: 'Solenoid valve', Quantity: '7' });
  });

  it('rejects unsupported file types', async () => {
    const { agent } = await registerOrg('supplier');
    const res = await agent.post('/api/inventory/import/parse').attach('file', Buffer.from('x'), 'stock.pdf');
    expect(res.status).toBe(400);
  });
});

describe('Paper register photo scan', () => {
  it('reports when photo reading is not configured', async () => {
    if (registerScanEnabled()) return; // only meaningful without ANTHROPIC_API_KEY
    const { agent } = await registerOrg('supplier');
    const fields = await agent.get('/api/inventory/import/fields');
    expect(fields.body.data.scanEnabled).toBe(false);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
    const res = await agent.post('/api/inventory/import/scan').attach('photos', jpeg, 'page.jpg');
    expect(res.status).toBe(500);
    expect(res.body.error.message).toMatch(/not set up/i);
  });
});
