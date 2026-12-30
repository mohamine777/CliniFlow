import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { createClock, type Clock } from '@cliniflow/db';
import { getEnv } from '../env.js';

export type RoleContext =
  | 'public'
  | 'auth'
  | 'patient'
  | 'booking'
  | 'staff'
  | 'operator';

export interface TxContext {
  roleContext: RoleContext;
  userId?: string | null;
  clinicId?: string | null;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool: pg.Pool;
  readonly clock: Clock;

  constructor() {
    const env = getEnv();
    this.pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: 12,
      idleTimeoutMillis: 15000,
    });
    this.clock = createClock();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  /**
   * Executes callback inside a single transaction on a single pooled connection
   * with transaction-local RLS context variables (`is_local = true`).
   * On COMMIT or ROLLBACK, Postgres automatically clears those settings so
   * connection pool reuse never leaks tenant state across requests.
   */
  async withTx<T>(
    ctx: TxContext,
    fn: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.role_context', $1, true)`, [
        ctx.roleContext,
      ]);
      await client.query(`SELECT set_config('app.user_id', $1, true)`, [
        ctx.userId ?? '',
      ]);
      await client.query(`SELECT set_config('app.clinic_id', $1, true)`, [
        ctx.clinicId ?? '',
      ]);

      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async checkHealth(): Promise<{ ok: boolean; role: string }> {
    const res = await this.pool.query<{ current_user: string }>(
      'SELECT current_user',
    );
    return {
      ok: true,
      role: res.rows[0]?.current_user ?? 'unknown',
    };
  }
}
