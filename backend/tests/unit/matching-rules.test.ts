import { describe, expect, it } from 'vitest';
import { normalizeManufacturer, normalizePartNumber, tokenize } from '../../src/modules/matching/normalize.js';
import { compareSpec, normalizeSpec, normalizeSpecKey } from '../../src/modules/matching/specs.js';

describe('normalization', () => {
  it('normalizes part numbers without stripping meaningful suffixes', () => {
    expect(normalizePartNumber('6205-2RS')).toBe('62052RS');
    expect(normalizePartNumber(' 6205 2rs ')).toBe('62052RS');
    expect(normalizePartNumber('6205.2RS')).toBe('62052RS');
    expect(normalizePartNumber('6205')).not.toBe(normalizePartNumber('6205-2RS'));
    expect(normalizePartNumber('')).toBeNull();
  });

  it('normalizes manufacturer names', () => {
    expect(normalizeManufacturer('SKF GmbH')).toBe(normalizeManufacturer('skf'));
    expect(normalizeManufacturer('Siemens AG')).toBe('siemens');
  });

  it('tokenizes descriptions', () => {
    expect(tokenize('Deep groove ball bearing for the conveyor')).toEqual(['deep', 'groove', 'ball', 'bearing', 'conveyor']);
  });
});

describe('technical specifications', () => {
  it('maps spec aliases to canonical keys', () => {
    expect(normalizeSpecKey('ID')).toBe('bore_diameter');
    expect(normalizeSpecKey('Inner diameter (mm)')).toBe('bore_diameter');
    expect(normalizeSpecKey('OD')).toBe('outer_diameter');
    expect(normalizeSpecKey('Rated voltage')).toBe('voltage');
  });

  it('converts units before comparing', () => {
    const req = normalizeSpec({ label: 'Bore', value: '1', unit: 'in' });
    const listed = normalizeSpec({ label: 'Bore diameter', value: '25.4 mm' });
    expect(compareSpec(req, listed).result).toBe('match');
    const kw = normalizeSpec({ label: 'Power', value: '5.5', unit: 'kW' });
    const hp = normalizeSpec({ label: 'Power', value: '7.5', unit: 'hp' });
    expect(compareSpec(kw, hp).result).toBe('conflict'); // 5.59 kW ≠ 5.5 kW exactly
    expect(compareSpec({ ...kw, tolerance: 0.2 * 1000 }, hp).result).toBe('match');
  });

  it('treats a 30 mm bore as a conflict for a 25 mm requirement', () => {
    const r = compareSpec(normalizeSpec({ label: 'Bore', value: '25', unit: 'mm' }), normalizeSpec({ label: 'Bore', value: '30', unit: 'mm' }));
    expect(r.result).toBe('conflict');
  });

  it('never silently matches incomparable or missing values', () => {
    const req = normalizeSpec({ label: 'Voltage', value: '24', unit: 'V' });
    expect(compareSpec(req, normalizeSpec({ label: 'Voltage', value: '24', unit: 'VAC' })).result).toBe('unknown');
    expect(compareSpec(req, undefined).result).toBe('missing');
    expect(compareSpec(normalizeSpec({ label: 'Seal', value: '2RS' }), normalizeSpec({ label: 'Seal', value: 'ZZ' })).result).toBe('conflict');
  });
});

describe('identifier codes are compared as text, not numbers', () => {
  it('detects seal-type conflicts (2Z vs 2RS)', () => {
    const r = compareSpec(normalizeSpec({ label: 'Seal type', value: '2RS' }), normalizeSpec({ label: 'Seal type', value: '2Z' }));
    expect(r.result).toBe('conflict');
  });
  it('does not treat frame sizes or port sizes as quantities', () => {
    expect(normalizeSpec({ label: 'Frame size', value: '132S' }).valueNum).toBeNull();
    expect(normalizeSpec({ label: 'Port size', value: '1/8"' }).valueNum).toBeNull();
    expect(normalizeSpec({ label: 'Width', value: '15 mm' })).toMatchObject({ valueNum: 15, unit: 'mm', canonicalValue: 15 });
  });
});
