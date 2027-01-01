import { z } from 'zod';
import { SUPPORTED_LOCALES } from './constants.js';
import { isValidWilaya } from './wilayas.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(uuidRegex, 'Invalid identifier');

export const wilayaSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((v) => isValidWilaya(v), 'Unknown Algerian wilaya');

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(3).max(160),
    password: z.string().min(6).max(200),
    locale: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

// Algerian mobile numbers use one canonical international representation.
export function normalizeContact(raw: string): string | null {
  const clean = raw.trim();
  if (clean.includes('@'))
    return z.string().email().max(160).safeParse(clean).success
      ? clean.toLowerCase()
      : null;
  const phone = clean
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\s().-]/g, '');
  const match = /^(?:0|\+213|00213)([567]\d{8})$/.exec(phone);
  return match ? '+213' + match[1] : null;
}
export const contactSchema = z
  .string()
  .trim()
  .min(3)
  .max(160)
  .transform((s, ctx) => {
    const contact = normalizeContact(s);
    if (contact) return contact;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid contact' });
    return z.NEVER;
  });
export const otpRequestSchema = z
  .object({
    contact: contactSchema.refine(v => v.includes('@')),
    purpose: z.enum(['register', 'reset']),
    locale: z.enum(SUPPORTED_LOCALES),
  })
  .strict();
export const passwordResetSchema = z
  .object({
    contact: contactSchema.refine(v => v.includes('@')),
    code: z.string().regex(/^\d{6}$/),
    password: z.string().min(8).max(128),
  })
  .strict();
export const registerPatientSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120),
    contact: contactSchema.refine(v => v.includes('@')),
    phone: contactSchema.refine(v => v.startsWith('+213')),
    code: z.string().regex(/^\d{6}$/),
    password: z.string().min(8).max(128),
    preferredLocale: z.enum(SUPPORTED_LOCALES).default('ar'),
    preferredWilaya: wilayaSchema.optional(),
  })
  .strict();
export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    preferredLocale: z.enum(SUPPORTED_LOCALES).optional(),
    preferredWilaya: wilayaSchema.nullable().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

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
    familyMemberId: z.string().uuid().optional(),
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
    patientName: z.string().optional(),
    paid: z.boolean().optional(),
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
