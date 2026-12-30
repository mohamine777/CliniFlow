import { HttpStatus } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';
import { ERROR_CODES } from '@cliniflow/contracts';
import { ApiException } from './api-error.js';

export function parseOrThrow<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  raw: unknown,
): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const msg = first
      ? `${first.path.join('.') || 'body'}: ${first.message}`
      : 'Invalid request input';
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ERROR_CODES.VALIDATION_ERROR,
      msg,
    );
  }
  return result.data;
}
