import { z } from 'zod';

export const TAP_COUNT = 59;

export const tapParams = z.object({ tap_number: z.coerce.number().int() });

export const assignTapBody = z.object({ beer_id: z.number().int().positive() }).strict();
