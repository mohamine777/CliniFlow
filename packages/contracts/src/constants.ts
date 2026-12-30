export const SUPPORTED_LOCALES = ['ar', 'fr', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ar';

export const DEFAULT_TIMEZONE = 'Africa/Algiers';
export const DEFAULT_CURRENCY = 'DZD';

export const ROLES = [
  'clinic_admin',
  'secretary',
  'doctor',
  'patient',
] as const;
export type ClinicRole = (typeof ROLES)[number];

export const APPOINTMENT_STATUSES = [
  'confirmed',
  'waiting',
  'called',
  'consulting',
  'completed',
  'canceled',
  'no_show',
  'moved',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const BOOKING_SOURCES = ['online', 'phone', 'walk_in'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const APPOINTMENT_MODES = ['in_person', 'follow_up'] as const;
export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

export const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  SESSION_REVOKED: 'SESSION_REVOKED',
  FORBIDDEN: 'FORBIDDEN',
  CSRF_INVALID: 'CSRF_INVALID',
  NOT_FOUND: 'NOT_FOUND',
  SLOT_TAKEN: 'SLOT_TAKEN',
  SLOT_UNAVAILABLE: 'SLOT_UNAVAILABLE',
  SHIFT_FULL: 'SHIFT_FULL',
  DUPLICATE_SHIFT_BOOKING: 'DUPLICATE_SHIFT_BOOKING',
  PRACTITIONER_CONFLICT: 'PRACTITIONER_CONFLICT',
  RESOURCE_CONFLICT: 'RESOURCE_CONFLICT',
  ALREADY_CANCELED: 'ALREADY_CANCELED',
  REVISION_CONFLICT: 'REVISION_CONFLICT',
  CANNOT_CANCEL_STARTED: 'CANNOT_CANCEL_STARTED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export function getLocaleDir(locale: Locale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function isSupportedLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function formatDzd(centimes: number, locale: Locale): string {
  const dinars = Math.round(centimes / 100);
  const formatted = new Intl.NumberFormat(
    locale === 'ar' ? 'fr-DZ' : locale === 'fr' ? 'fr-DZ' : 'en-US',
    { maximumFractionDigits: 0 },
  ).format(dinars);
  if (locale === 'ar') return `${formatted} دج`;
  return `${formatted} DZD`;
}
