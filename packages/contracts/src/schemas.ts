import { z } from 'zod';
import { SUPPORTED_LOCALES } from './constants.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(uuidRegex, 'Invalid identifier');

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(3).max(160),
    password: z.string().min(6).max(200),
    locale: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

export const directoryQuerySchema = z
  .object({
    wilaya: z.string().trim().max(80).optional(),
    commune: z.string().trim().max(80).optional(),
    specialty: z.string().trim().max(80).optional(),
    language: z.string().trim().max(10).optional(),
    date: z.string().regex(isoDateRegex, 'Expected YYYY-MM-DD').optional(),
    cursor: z.string().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();
export type DirectoryQuery = z.infer<typeof directoryQuerySchema>;

export const slotsQuerySchema = z
  .object({
    date: z.string().regex(isoDateRegex, 'Expected YYYY-MM-DD').optional(),
  })
  .strict();
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const createBookingSchema = z
  .object({
    slotId: z.string().min(1).max(100),
    serviceId: z.string().min(1).max(100),
  })
  .strict();
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const cancelBookingSchema = z
  .object({
    revision: z.number().int().min(1),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const createShiftSchema = z
  .object({
    affiliationId: uuidSchema,
    roomId: uuidSchema,
    localDate: z.string().date(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().min(5).max(180),
    cap: z.number().int().min(1).max(200),
    mode: z.enum(['timed_slot','hybrid','numbered_shift']).default('timed_slot'),
    weeks: z.number().int().min(1).max(12).default(1),
    replaceId: uuidSchema.optional(),
    reservedCount: z.number().int().min(0).max(100).default(0),
    breaks: z
      .array(
        z
          .object({
            startsAt: z.string().datetime({ offset: true }),
            endsAt: z.string().datetime({ offset: true }),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export const createClinicPatientSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160),
    phone: z.string().trim().min(6).max(40).optional(),
    email: z.string().trim().email().max(160).optional(),
  })
  .strict();
export type CreateClinicPatientInput = z.infer<
  typeof createClinicPatientSchema
>;

export const bookingResponseSchema = z
  .object({
    id: z.string(),
    status: z.string(),
    start: z.string(),
    end: z.string(),
    timeZone: z.string(),
    clinicName: z.string(),
    doctorName: z.string(),
    serviceName: z.string(),
    room: z.string(),
    feeCentimes: z.number().int(),
    ticketNumber: z.string(),
    revision: z.number().int(),
  })
  .strict();
export type BookingResponse = z.infer<typeof bookingResponseSchema>;

export const directoryItemSchema = z.object({
  affiliationId: z.string(),
  clinicId: z.string(),
  clinicSlug: z.string(),
  clinicName: z.string(),
  wilaya: z.string(),
  commune: z.string(),
  address: z.string(),
  timeZone: z.string(),
  practitionerId: z.string(),
  doctorName: z.string(),
  specialtyCode: z.string(),
  specialtyLabels: z.object({
    ar: z.string(),
    fr: z.string(),
    en: z.string(),
  }),
  languages: z.array(z.string()),
  appointmentModes: z.array(z.string()),
  minFeeCentimes: z.number().int(),
  nextAvailableAt: z.string().nullable(),
  availableCount: z.number().int(),
  defaultRoom: z.string().nullable(),
});
export type DirectoryItem = z.infer<typeof directoryItemSchema>;

export const publicSlotSchema = z.object({
  slotId: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  localDate: z.string(),
  timeZone: z.string(),
  serviceId: z.string(),
  serviceName: z.string(),
  feeCentimes: z.number().int(),
  durationMinutes: z.number().int(),
  room: z.string(),
});
export type PublicSlot = z.infer<typeof publicSlotSchema>;
