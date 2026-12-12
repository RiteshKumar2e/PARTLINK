import { z } from 'zod';
import { CONDITIONS, FULFILMENT_METHODS, REQUEST_STATUSES, URGENCIES } from '../../db/schema.js';
import { CATEGORY_KEYS } from '../inventory/categories.js';
import { specQuerySchema } from '../matching/matching.schemas.js';
import { optionalText, pageQuery } from '../../lib/validate.js';

export const createRequestSchema = z.object({
  title: z.string().trim().min(4, 'Give the request a short title.').max(160),
  partName: z.string().trim().min(2, 'Part name is required.').max(160),
  manufacturer: optionalText(120),
  partNumber: optionalText(80),
  category: z.enum(CATEGORY_KEYS, { message: 'Select a category.' }),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(1_000_000),
  urgency: z.enum(URGENCIES).default('normal'),
  requiredBy: z.coerce
    .date()
    .refine((d) => d.getTime() > Date.now(), 'Required-by date must be in the future.')
    .refine((d) => d.getTime() < Date.now() + 365 * 86_400_000, 'Required-by date must be within a year.'),
  machineInfo: optionalText(500),
  fulfilmentPreference: z.enum(FULFILMENT_METHODS).default('either'),
  acceptableConditions: z.array(z.enum(CONDITIONS)).min(1, 'Accept at least one condition.').default(['new']),
  maxDistanceKm: z.coerce.number().int().min(1).max(5000).nullable().optional(),
  notes: optionalText(2000),
  specs: z.array(specQuerySchema).max(15).default([]),
});

export const listRequestsSchema = pageQuery.extend({
  scope: z.enum(['mine', 'incoming']).default('mine'),
  status: z.enum(REQUEST_STATUSES).optional(),
  active: z.enum(['true', 'false']).optional(),
  matchedOnly: z.enum(['true', 'false']).optional(),
  urgency: z.enum(URGENCIES).optional(),
  q: z.string().trim().max(120).optional(),
});

export const cancelSchema = z.object({ reason: optionalText(500) });
