import { z } from 'zod';

export const queueCalledEventSchema = z
  .object({
    sequence: z.number().int().positive(),
    number: z.string(),
    room: z.string(),
    status: z.literal('called'),
  })
  .strict();

export const bookingChangedEventSchema = z
  .object({
    bookingId: z.string(),
    clinicId: z.string(),
    status: z.string(),
    revision: z.number().int(),
    occurredAt: z.string(),
  })
  .strict();

export type QueueCalledEvent = z.infer<typeof queueCalledEventSchema>;
export type BookingChangedEvent = z.infer<typeof bookingChangedEventSchema>;
