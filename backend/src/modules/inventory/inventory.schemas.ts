import { z } from 'zod';
import { CONDITIONS, STOCK_STATUSES, VISIBILITIES } from '../../db/schema.js';
import { CATEGORY_KEYS } from './categories.js';
import { optionalText, pageQuery } from '../../lib/validate.js';

export const specInputSchema = z.object({
  label: z.string().trim().min(1, 'Specification name is required.').max(60),
  value: z.string().trim().min(1, 'Specification value is required.').max(120),
  unit: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => v || null),
});

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a 3-letter ISO currency code.');

export const itemInputSchema = z.object({
  name: z.string().trim().min(2, 'Part name is required.').max(160),
  manufacturer: optionalText(120),
  partNumber: optionalText(80),
  modelNumber: optionalText(80),
  sku: optionalText(80),
  category: z.enum(CATEGORY_KEYS, { message: 'Select a valid category.' }),
  description: optionalText(2000),
  condition: z.enum(CONDITIONS),
  conditionNotes: optionalText(500),
  quantityAvailable: z.coerce.number().int().min(0).max(1_000_000),
  minOrderQuantity: z.coerce.number().int().min(1).max(1_000_000).default(1),
  unit: z.string().trim().min(1).max(20).default('pcs'),
  price: z.coerce.number().min(0).max(1_000_000_000).nullable().optional(),
  currency: currencySchema.default('INR'),
  visibility: z.enum(VISIBILITIES).default('network'),
  storageLocation: optionalText(160),
  specs: z.array(specInputSchema).max(40).default([]),
  /** Owner attests the quantity was physically counted now. */
  confirmStock: z.boolean().default(false),
  markUnavailable: z.boolean().default(false),
});

export const itemUpdateSchema = itemInputSchema.partial().extend({ specs: z.array(specInputSchema).max(40).optional() });

export const listQuerySchema = pageQuery.extend({
  q: z.string().trim().max(120).optional(),
  category: z.enum(CATEGORY_KEYS).optional(),
  condition: z.enum(CONDITIONS).optional(),
  status: z.enum(STOCK_STATUSES).optional(),
  stale: z.enum(['true', 'false']).optional(),
  sort: z.enum(['updated', 'name', 'quantity', 'verified']).default('updated'),
  dir: z.enum(['asc', 'desc']).default('desc'),
});

export const reportSchema = z.object({
  reason: z.enum(['inaccurate_stock', 'misleading_specs', 'counterfeit_suspected', 'duplicate', 'other']),
  details: optionalText(1000),
});

export type ItemInput = z.output<typeof itemInputSchema>;
export type ItemUpdate = z.output<typeof itemUpdateSchema>;
