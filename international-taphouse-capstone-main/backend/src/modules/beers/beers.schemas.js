import { z } from 'zod';

const id = z.coerce.number().int().positive();
const bodyId = z.number().int().positive();

const listFilters = {
  status: z.enum(['available', 'archived']).default('available'),
  serving_type: z.enum(['draft', 'bottle']).optional(),
  style_id: id.optional(),
  brewery_id: id.optional(),
  country_code: z
    .string()
    .regex(/^[A-Za-z]{2}$/, 'must be a two-letter country code')
    .transform((code) => code.toUpperCase())
    .optional(),
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
};

export const listBeersQuery = z.object(listFilters).strict();

export const adminListBeersQuery = z
  .object({
    ...listFilters,
    details_complete: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
  })
  .strict();

export const beerIdParams = z.object({ id });

const beerFields = {
  name: z.string().trim().min(1).max(200),
  brewery_id: bodyId,
  style_id: bodyId.nullable(),
  abv: z.number().min(0).max(70),
  serving_type: z.enum(['draft', 'bottle']),
  history: z.string().trim().max(5000).nullable(),
  ingredient_ids: z
    .array(bodyId)
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length, 'must not repeat an ingredient'),
};

// status and tap_number are deliberately absent: they change only through
// the tap and archive endpoints, and .strict() rejects them here.
export const createBeerBody = z
  .object({
    ...beerFields,
    style_id: beerFields.style_id.default(null),
    history: beerFields.history.default(null),
    ingredient_ids: beerFields.ingredient_ids.default([]),
  })
  .strict();

export const updateBeerBody = z
  .object(beerFields)
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'send at least one field to change');
