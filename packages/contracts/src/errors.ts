import { z } from 'zod';
import type { ErrorCode } from './constants.js';

export const errorEnvelopeSchema = z
  .object({
    code: z.string(),
    requestId: z.string(),
    message: z.string().optional(),
    alternatives: z
      .array(
        z.object({
          slotId: z.string(),
          startsAt: z.string(),
          endsAt: z.string(),
          feeCentimes: z.number().int(),
        }),
      )
      .optional(),
  })
  .strict();

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

export interface ApiErrorBody {
  code: ErrorCode;
  requestId: string;
  message?: string;
  alternatives?: Array<{
    slotId: string;
    startsAt: string;
    endsAt: string;
    feeCentimes: number;
  }>;
}
