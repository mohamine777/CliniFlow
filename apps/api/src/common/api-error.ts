import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '@cliniflow/contracts';

export class ApiException extends HttpException {
  readonly code: ErrorCode;
  readonly alternatives?: Array<{
    slotId: string;
    startsAt: string;
    endsAt: string;
    feeCentimes: number;
  }>;

  constructor(
    status: HttpStatus,
    code: ErrorCode,
    message?: string,
    alternatives?: Array<{
      slotId: string;
      startsAt: string;
      endsAt: string;
      feeCentimes: number;
    }>,
  ) {
    super({ code, message }, status);
    this.code = code;
    this.alternatives = alternatives;
  }
}

export function isPgError(err: unknown, code: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  return (err as { code?: unknown }).code === code;
}

export function pgConstraintName(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const c = (err as { constraint?: unknown }).constraint;
  return typeof c === 'string' ? c : undefined;
}
