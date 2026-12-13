import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters.')
  .max(128)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and numbers.');

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).pipe(z.string().max(254));

export const locationSchema = z.object({
  addressLine: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, 'City is required.').max(100),
  region: z.string().trim().max(100).optional(),
  country: z.string().trim().min(2, 'Country is required.').max(100),
  postalCode: z.string().trim().max(20).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  /** Industrial area, e.g. "MIDC Hingna, Nagpur". Blank clears it; absent leaves it unchanged. */
  industrialArea: z
    .string()
    .max(120)
    .optional()
    .transform((v) => (v === undefined ? undefined : v.replace(/\s+/g, ' ').trim() || null)),
});

export const registerSchema = z
  .object({
    organizationName: z.string().trim().min(2, 'Organization name is required.').max(160),
    organizationType: z.enum(['factory', 'supplier', 'repair_shop']),
    fullName: z.string().trim().min(2, 'Your name is required.').max(120),
    jobTitle: z.string().trim().max(120).optional(),
    email: emailSchema,
    password: passwordSchema,
    phone: z.string().trim().max(40).optional(),
    /** Id of the business whose invitation link was used. */
    referralCode: z.string().trim().max(40).optional(),
  })
  .extend(locationSchema.shape);

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
