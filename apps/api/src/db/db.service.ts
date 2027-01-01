import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { createClock, DEMO_IDS, type Clock } from '@cliniflow/db';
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
      max: env.DB_POOL_MAX,
      connectionTimeoutMillis: env.DB_CONNECT_TIMEOUT_MS,
      statement_timeout: env.DB_STATEMENT_TIMEOUT_MS,
      idle_in_transaction_session_timeout: 30000,
      idleTimeoutMillis: 15000,
    });
    this.pool.on('error', () => console.error('CliniFlow database idle connection failed.'));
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

  async assertReady(): Promise<void> {
    const env = getEnv();
    const role = (await this.pool.query<{
      current_user: string; safe_role: boolean; may_write_ledger: boolean; has_required_migration: boolean;
    }>(`SELECT current_user, NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
      AND NOT EXISTS (SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
        WHERE n.nspname='public' AND t.relkind='r' AND pg_has_role(current_user,t.relowner,'MEMBER')) AS safe_role,
      has_table_privilege(current_user,'public.schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE') AS may_write_ledger,
      EXISTS (SELECT FROM public.schema_migrations WHERE name='0017_production_readiness.sql') AS has_required_migration
      FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
    if (!role || role.current_user !== 'cliniflow_app' || !role.safe_role || role.may_write_ledger || !role.has_required_migration)
      throw new Error('Restricted database role or required schema not ready');
    if (env.NODE_ENV === 'production') {
      const hasDemo = await this.withTx({roleContext:'auth'},async c =>
        (await c.query('SELECT 1 FROM users WHERE id=ANY($1::uuid[]) LIMIT 1',[Object.values(DEMO_IDS.users)])).rowCount !== 0);
      if (hasDemo) throw new Error('Synthetic fixture accounts are forbidden in production');
    }
  }

  async checkHealth(): Promise<{ ok: boolean; role: string }> {
    const res = await this.pool.query<{ current_user: string }>(
      "SELECT current_user WHERE EXISTS (SELECT FROM public.schema_migrations WHERE name='0017_production_readiness.sql')",
    );
    if (!res.rowCount) throw new Error('Schema not ready');
    return {
      ok: true,
      role: res.rows[0]?.current_user ?? 'unknown',
    };
  }
}
