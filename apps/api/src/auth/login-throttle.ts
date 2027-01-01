import { createHmac } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getEnv } from '../env.js';

export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const LOGIN_ACCOUNT_LIMIT = 8;
export const LOGIN_SOURCE_LIMIT = 120;
type Scope = 'source' | 'account';

export function loginBucket(scope: Scope, value: string): string {
  return createHmac('sha256', getEnv().CSRF_SECRET)
    .update(JSON.stringify(['password-login-v1', scope, value]))
    .digest('hex');
}

// Atomic across workers/restarts. Return false (do not throw inside the transaction)
// so the caller can commit prior charges and rejected-password attempts.
export async function reserveLogin(
  client: PoolClient, scope: Scope, bucket: string, limit: number,
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO public.login_throttle AS t (bucket,scope,hits) VALUES ($1,$2,1)
     ON CONFLICT(bucket) DO UPDATE SET
       hits=CASE WHEN t.window_start <= statement_timestamp()-$4*interval '1 second' THEN 1 ELSE t.hits+1 END,
       window_start=CASE WHEN t.window_start <= statement_timestamp()-$4*interval '1 second' THEN statement_timestamp() ELSE t.window_start END
     WHERE t.scope=$2 AND (t.hits<$3 OR t.window_start <= statement_timestamp()-$4*interval '1 second')
     RETURNING hits`,
    [bucket,scope,limit,LOGIN_WINDOW_SECONDS],
  );
  return result.rowCount === 1;
}
