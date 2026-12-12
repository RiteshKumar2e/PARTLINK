import { z } from 'zod';
import { CONDITIONS, FULFILMENT_METHODS, QUOTATION_STATUSES } from '../../db/schema.js';
import { currencySchema } from '../inventory/inventory.schemas.js';
import { optionalText, pageQuery } from '../../lib/validate.js';

export const submitQuotationSchema = z.object({
  inventoryItemId: z.string().uuid().nullable().optional(),
  partDescription: z.string().trim().min(2, 'Describe the part you are offering.').max(200),
  manufacturer: optionalText(120),
  partNumber: optionalText(80),
  condition: z.enum(CONDITIONS),
  quantity: z.coerce.number().int().min(1).max(1_000_000),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
  currency: currencySchema.default('INR'),
  confirmAvailability: z.literal(true, { message: 'Confirm that the quoted quantity is physically available.' }),
  fulfilmentMethod: z.enum(FULFILMENT_METHODS),
  leadTimeNote: optionalText(200),
  terms: optionalText(1000),
  validUntil: z.coerce
    .date()
    .refine((d) => d.getTime() > Date.now(), 'Validity must end in the future.')
    .refine((d) => d.getTime() <= Date.now() + 31 * 86_400_000, 'Quotations can be valid for at most 31 days.'),
});

export const listQuotationsSchema = pageQuery.extend({
  scope: z.enum(['received', 'submitted']).default('received'),
  status: z.enum(QUOTATION_STATUSES).optional(),
});

export const respondSchema = z.object({ note: optionalText(500) });
