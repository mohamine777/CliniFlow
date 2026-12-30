import 'reflect-metadata';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/http-exception.filter.js';
import { getEnv } from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.use(cookieParser());
  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-request-id'];
    const reqId =
      typeof incoming === 'string' && incoming.length <= 64
        ? incoming
        : randomUUID();
    req.requestId = reqId;
    res.setHeader('x-request-id', reqId);
    next();
  });

  app.enableCors({
    origin: env.WEB_ORIGIN,
    credentials: true,
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
  });

  app.useGlobalFilters(new ApiExceptionFilter());

  await app.listen(env.API_PORT, '127.0.0.1');
  console.log(`CliniFlow API listening on http://127.0.0.1:${env.API_PORT}`);
}

bootstrap().catch((err: unknown) => {
  console.error('Failed to start CliniFlow API:', err);
  process.exit(1);
});
