import dotenv from 'dotenv';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export async function runMigrations(connectionString?: string): Promise<string[]> {
  const url =
    connectionString ??
    process.env.DATABASE_MIGRATION_URL ??
    (process.env.NODE_ENV === 'production' ? undefined : process.env.DATABASE_URL);
  if (!url) {
    throw new Error('DATABASE_MIGRATION_URL is required to run migrations.');
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const applied: string[] = [];

  try {
    // Serialize migration runners at the database level; released automatically on disconnect.
    await client.query('SELECT pg_advisory_lock(741015, 1)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const migrationsDir = path.resolve(__dirname, '../migrations');
    const files = (await readdir(migrationsDir))
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const existing = await client.query(
        'SELECT 1 FROM schema_migrations WHERE name = $1',
        [file],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        // On first cluster-wide creation, provision the restricted login from the
        // explicitly configured application URL. Never embed a password in SQL.
        const createsAppRole = file === '0002_rls.sql' &&
          (await client.query("SELECT 1 FROM pg_roles WHERE rolname='cliniflow_app'")).rowCount === 0;
        let rolePassword: string | undefined;
        if (createsAppRole) {
          const dbName = decodeURIComponent(new URL(url).pathname.slice(1));
          const appUrl = dbName.endsWith('_test') ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
          if (!appUrl) throw new Error('Configure the matching application database URL before first migration.');
          const app = new URL(appUrl);
          if (app.username !== 'cliniflow_app' || !app.password ||
              decodeURIComponent(app.pathname.slice(1)) !== dbName) {
            throw new Error('Application URL must specify cliniflow_app, a nonempty password, and the same database.');
          }
          rolePassword = decodeURIComponent(app.password);
        }
        await client.query(sql);
        if (rolePassword !== undefined) {
          // PostgreSQL format(%L) safely quotes a runtime value, even with punctuation.
          // Do not print the returned command or any connection strings.
          const command = await client.query<{ sql: string }>(
            "SELECT format('ALTER ROLE cliniflow_app PASSWORD %L', $1::text) AS sql", [rolePassword],
          );
          await client.query(command.rows[0]!.sql);
        }
        await client.query(
          'INSERT INTO schema_migrations (name) VALUES ($1)',
          [file],
        );
        await client.query('COMMIT');
        applied.push(file);
        console.log(`Applied migration: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    if (applied.length === 0) {
      console.log('Database schema is already up to date.');
    }
    return applied;
  } finally {
    await client.end();
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  runMigrations().catch((err: unknown) => {
    console.error('Migration failed. Check the configured database, role and migration SQL.');
    // Error details may contain credentials; only the exit status is emitted.
    void err;
    process.exit(1);
  });
}
