import { z } from 'zod';
import { CONDITIONS } from '../../db/schema.js';
import { CATEGORY_KEYS } from '../inventory/categories.js';

export const specQuerySchema = z.object({
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(120),
  unit: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .transform((v) => v || null),
  tolerance: z.coerce.number().min(0).max(100_000).optional().nullable(),
});

export const searchSchema = z.object({
  text: z.string().trim().max(160).optional(),
  partNumber: z.string().trim().max(80).optional(),
  manufacturer: z.string().trim().max(120).optional(),
  category: z.enum(CATEGORY_KEYS).optional(),
  specs: z.array(specQuerySchema).max(15).default([]),
  conditions: z.array(z.enum(CONDITIONS)).max(3).optional(),
  quantity: z.coerce.number().int().min(1).max(1_000_000).optional(),
  requireFullQuantity: z.boolean().default(false),
  maxDistanceKm: z.coerce.number().int().min(1).max(5000).optional(),
  verifiedOnly: z.boolean().default(false),
  confirmedStockOnly: z.boolean().default(false),
  sort: z.enum(['relevance', 'distance', 'price', 'freshness']).default('relevance'),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
