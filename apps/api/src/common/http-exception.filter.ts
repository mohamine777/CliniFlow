import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ERROR_CODES, type ApiErrorBody } from '@cliniflow/contracts';
import { ApiException } from './api-error.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? randomUUID();

    if (exception instanceof ApiException) {
      const body: ApiErrorBody = {
        code: exception.code,
        requestId,
        ...(exception.alternatives
          ? { alternatives: exception.alternatives }
          : {}),
      };
      res.status(exception.getStatus()).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code =
        status === HttpStatus.UNAUTHORIZED
          ? ERROR_CODES.UNAUTHORIZED
          : status === HttpStatus.FORBIDDEN
            ? ERROR_CODES.FORBIDDEN
            : status === HttpStatus.NOT_FOUND
              ? ERROR_CODES.NOT_FOUND
              : status === HttpStatus.CONFLICT
                ? ERROR_CODES.SLOT_TAKEN
                : status === HttpStatus.TOO_MANY_REQUESTS
                  ? ERROR_CODES.RATE_LIMITED
                  : status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.VALIDATION_ERROR;
      const body: ApiErrorBody = { code, requestId };
      res.status(status).json(body);
      return;
    }

    // Never leak raw stack traces, SQL, passwords or tokens to clients
    console.error(`[${requestId}] Unhandled error`);
    const body: ApiErrorBody = {
      code: ERROR_CODES.INTERNAL_ERROR,
      requestId,
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
