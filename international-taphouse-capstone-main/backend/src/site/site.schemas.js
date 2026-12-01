import { z } from 'zod';
import { passwordProblem } from './localAuth.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2026-12-31');
const id = z.coerce.number().int().positive();

export const EVENT_TYPES = ['birthday', 'private_party', 'work_event', 'group_outing', 'fundraiser', 'other'];
export const BOOKING_STATUSES = ['new', 'confirmed', 'declined', 'cancelled'];

// Public booking form (proposal: date, time, party size, event type, contact
// info; no payment). `website` is a honeypot field that people never see.
export const bookingBody = z
  .object({
    event_date: isoDate,
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time like 19:30'),
    party_size: z.number().int().min(1).max(500),
    event_type: z.enum(EVENT_TYPES),
    contact_name: z.string().trim().min(1).max(100),
    contact_email: z.email().max(200),
    contact_phone: z
      .string()
      .trim()
      .regex(/^[0-9+().\-\s]{7,30}$/, 'must be a phone number')
      .nullable()
      .default(null),
    notes: z.string().trim().max(1000).nullable().default(null),
    website: z.string().max(200).optional(),
  })
  .strict();

export const viewEventBody = z.object({ beer_id: z.number().int().positive(), visit_id: z.uuid() }).strict();

export const loginBody = z
  .object({
    email: z.email().max(200),
    password: z.string().min(1).max(200),
    portal: z.enum(['staff', 'manager', 'menu']),
  })
  .strict();

export const menuFiltersQuery = z
  .object({
    status: z.enum(['available', 'archived']).default('available'),
    serving_type: z.enum(['draft', 'bottle']).optional(),
  })
  .strict();

export const beerIdParams = z.object({ id });
export const idParams = z.object({ id });

export const bookingListQuery = z
  .object({
    status: z.enum(BOOKING_STATUSES).optional(),
    when: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
    limit: z.coerce.number().int().min(1).max(200).default(100),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const bookingPatchBody = z.object({ status: z.enum(BOOKING_STATUSES) }).strict();

export const topBeersQuery = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

const password = z.string().superRefine((value, ctx) => {
  const problem = passwordProblem(value);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

export const staffCreateBody = z
  .object({
    email: z.email().max(200),
    display_name: z.string().trim().min(1).max(100),
    role: z.enum(['manager', 'staff']),
    password,
  })
  .strict();

export const staffPatchBody = z
  .object({
    display_name: z.string().trim().min(1).max(100),
    role: z.enum(['manager', 'staff']),
    is_active: z.boolean(),
    password,
  })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'send at least one field to change');

export const passwordChangeBody = z
  .object({ current_password: z.string().min(1).max(200), new_password: password })
  .strict();

export const calendarQuery = z
  .object({ from: isoDate, to: isoDate })
  .strict()
  .refine((v) => v.from <= v.to, { message: 'from must be on or before to', path: ['to'] });

export const suggestionBody = z
  .object({
    kind: z.enum(['drink', 'idea']),
    body: z.string().trim().min(1, 'Write your suggestion').max(1000),
    submitted_name: z.string().trim().max(60).nullable().optional(),
  })
  .strict();

export const suggestionListQuery = z.object({ status: z.enum(['new', 'done']).optional() }).strict();

export const suggestionPatchBody = z.object({ status: z.enum(['new', 'done']) }).strict();

export const staffPickBody = z
  .object({
    beer_id: z.number().int().positive(),
    staff_name: z.string().trim().min(1, 'Add your name').max(40),
    note: z.string().trim().max(200).nullable().optional(),
  })
  .strict();
