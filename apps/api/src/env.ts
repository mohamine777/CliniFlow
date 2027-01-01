import { isIP } from 'node:net';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  TRUSTED_PROXY_IP: z.string().optional(),
  SESSION_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_-]+$/).default('cliniflow_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  CSRF_SECRET: z.string().min(8),
  TEST_CLOCK_ISO: z.string().optional(),
  DB_POOL_MAX: z.coerce.number().int().min(2).max(50).default(12),
  DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  OTP_MODE: z.string().optional(),
  OTP_SECRET: z.string().optional(),
  GMAIL_USER: z.string().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),
  REMINDERS_ENABLED: z.enum(['true','false']).default('false'),
});

export type AppEnv = z.infer<typeof envSchema>;

// Only emit field names and controlled messages, never the submitted values.
export function parseAppEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const keys = [...new Set(parsed.error.issues.map(i => i.path.join('.')))];
    throw new Error('Invalid API configuration fields: ' + keys.join(', '));
  }
  const env = parsed.data;
  if (env.NODE_ENV !== 'production') return env;
  const errors: string[] = [];
  try {
    const app = new URL(env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(app.protocol) ||
        app.username !== 'cliniflow_app' || decodeURIComponent(app.password).length < 32 ||
        [env.CSRF_SECRET,env.OTP_SECRET].includes(decodeURIComponent(app.password)) || !app.hostname ||
        !app.pathname.slice(1) || app.searchParams.has('user') || app.searchParams.has('password') ||
        app.searchParams.has('options') || app.searchParams.has('host')) errors.push('DATABASE_URL must use the restricted application role');
  } catch { errors.push('DATABASE_URL is invalid'); }
  const origin = new URL(env.WEB_ORIGIN);
  if (origin.protocol !== 'https:' || origin.origin !== env.WEB_ORIGIN || origin.username || origin.password) errors.push('WEB_ORIGIN must be an exact HTTPS origin');
  if (!env.TRUSTED_PROXY_IP || !isIP(env.TRUSTED_PROXY_IP) || ['0.0.0.0','::'].includes(env.TRUSTED_PROXY_IP)) errors.push('TRUSTED_PROXY_IP must be one explicit proxy address');
  if (env.SESSION_COOKIE_NAME !== '__Host-cliniflow_session' || env.SESSION_TTL_HOURS > 24) errors.push('Production requires the __Host cookie and a session TTL of at most 24 hours');
  if (env.CSRF_SECRET.length < 32 || (env.OTP_SECRET?.length ?? 0) < 32 || env.CSRF_SECRET === env.OTP_SECRET) errors.push('Configure distinct CSRF_SECRET and OTP_SECRET of at least 32 characters');
  if (env.OTP_MODE !== 'live' || !env.GMAIL_USER || !z.string().email().safeParse(env.GMAIL_USER).success ||
      !/^[A-Za-z0-9]{16}$/.test(env.GMAIL_APP_PASSWORD?.replace(/\s/g,'') ?? '')) errors.push('Live Gmail OTP configuration is required');
  // Runtime containers must not possess owner/test secrets or synthetic seed/clock settings.
  const forbidden = ['DATABASE_MIGRATION_URL','TEST_DATABASE_MIGRATION_URL','TEST_DATABASE_URL','DEMO_USER_PASSWORD','TEST_CLOCK_ISO','SEED_MODE','LOCAL_PG_PASSWORD'];
  if (forbidden.some(key => raw[key]?.trim())) errors.push('Remove migration, test, owner, seed and fake-clock configuration from API runtime');
  if (errors.length) throw new Error('Invalid production configuration: ' + errors.join('; '));
  return env;
}

let cachedEnv: AppEnv | null = null;
export function getEnv(): AppEnv {
  cachedEnv ??= parseAppEnv(process.env);
  return cachedEnv;
}
