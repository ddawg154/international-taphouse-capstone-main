import { z } from 'zod';

const name = z.string().trim().min(1).max(200);
const countryCode = z
  .string()
  .regex(/^[A-Za-z]{2}$/, 'must be a two-letter country code')
  .transform((code) => code.toUpperCase());

const atLeastOne = (schema) =>
  schema
    .partial()
    .strict()
    .refine((body) => Object.keys(body).length > 0, 'send at least one field to change');

const brewery = z.object({
  name,
  country_code: countryCode,
  city: z.string().trim().min(1).max(200).nullable(),
  website_url: z.url().max(500).nullable(),
});

const style = z.object({
  name,
  description: z.string().trim().max(1000).nullable(),
});

const ingredient = z.object({
  name,
  category: z.enum(['malt', 'hop', 'yeast', 'adjunct', 'other']),
  is_active: z.boolean(),
});

export const idParams = z.object({ id: z.coerce.number().int().positive() });
const noQuery = z.object({}).strict();

// One entry per lookup list. `table` and `columns` are fixed here in code and
// never come from a request, which is what makes it safe for
// lookups.queries.js to place them in SQL text.
export const LOOKUPS = {
  breweries: {
    table: 'breweries',
    entityType: 'brewery',
    columns: ['name', 'country_code', 'city', 'website_url'],
    createBody: brewery.extend({ city: brewery.shape.city.default(null), website_url: brewery.shape.website_url.default(null) }).strict(),
    updateBody: atLeastOne(brewery),
    listQuery: noQuery,
  },
  styles: {
    table: 'styles',
    entityType: 'style',
    columns: ['name', 'description'],
    createBody: style.extend({ description: style.shape.description.default(null) }).strict(),
    updateBody: atLeastOne(style),
    listQuery: noQuery,
  },
  ingredients: {
    table: 'ingredients',
    entityType: 'ingredient',
    columns: ['name', 'category', 'is_active'],
    createBody: ingredient.extend({ is_active: ingredient.shape.is_active.default(true) }).strict(),
    updateBody: atLeastOne(ingredient),
    listQuery: z
      .object({
        is_active: z
          .enum(['true', 'false'])
          .transform((value) => value === 'true')
          .optional(),
      })
      .strict(),
  },
};
