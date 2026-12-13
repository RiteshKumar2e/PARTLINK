import { describe, expect, it } from 'vitest';
import { validateRows } from '../../src/modules/inventory/import.service.js';
import { scanToImport } from '../../src/modules/inventory/register-scan.js';

describe('paper register photo scan', () => {
  it('turns scanned lines into rows the normal validator accepts', () => {
    const blank = { manufacturer: '', partNumber: '', unit: '', price: '', storageLocation: '', remarks: '' };
    const out = scanToImport({
      notes: '',
      rows: [
        { ...blank, name: 'Ball bearing', category: 'bearings', condition: 'new', quantity: '12', manufacturer: 'SKF', partNumber: '6205-2RS', price: '450', unclear: false },
        { ...blank, name: 'V belt', category: 'belts_chains', condition: 'used', quantity: '3', storageLocation: 'Rack B2', unclear: true },
      ],
    });
    expect(out.unclearRows).toEqual([3]);
    const result = validateRows(out.rows, out.suggestedMapping, { currency: 'INR' });
    expect(result).toMatchObject({ totalRows: 2, invalidRows: 0 });
    expect(result.valid[0]!.input).toMatchObject({ name: 'Ball bearing', category: 'bearings', partNumber: '6205-2RS', quantityAvailable: 12 });
    expect(result.valid[1]!.input).toMatchObject({ storageLocation: 'Rack B2', condition: 'used' });
  });

});
