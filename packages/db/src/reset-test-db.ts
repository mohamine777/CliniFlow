import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export async function resetTestDatabase(
  connectionString?: string,
  options?: { seed?: boolean },
): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing test reset in production.');
  const url = connectionString ?? process.env.TEST_DATABASE_MIGRATION_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_MIGRATION_URL is required.');
  }

  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test') || !['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)) {
    throw new Error(
      `Refusing to reset database "${dbName}": only local databases ending with "_test" may be reset.`,
    );
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    console.log(`Reset isolated test database: ${dbName}`);
  } finally {
    await client.end();
  }

  await runMigrations(url);
  if (options?.seed !== false) {
    await runSeed(url);
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  resetTestDatabase().catch((err: unknown) => {
    console.error('Test DB reset failed:', err);
    process.exit(1);
  });
}
