import 'reflect-metadata';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/http-exception.filter.js';
import { productionHttp } from './common/production-http.js';
import { DbService } from './db/db.service.js';
import { getEnv } from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (process.env.NODE_ENV !== 'production') dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
    abortOnError: false,
  });
  try {
    app.disable('x-powered-by');
    // Only an explicit, single, trusted ingress can supply a client IP.
    app.set('trust proxy', env.NODE_ENV === 'production' ? env.TRUSTED_PROXY_IP! : false);
    app.use(productionHttp(env));
    app.use(cookieParser());
    app.enableCors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
    });
    app.useGlobalFilters(new ApiExceptionFilter());
    app.enableShutdownHooks();
    await app.get(DbService).assertReady();
    await app.listen(env.API_PORT, env.API_HOST);
    console.log('CliniFlow API listening on configured address.');
  } catch (err) {
    await app.close();
    throw err;
  }
}

bootstrap().catch(() => {
  // Do not log exception objects (database URLs, passwords or SQL can be embedded).
  console.error('CliniFlow API startup refused. Check configuration, restricted database role, migration status and production fixture policy.');
  process.exit(1);
});
