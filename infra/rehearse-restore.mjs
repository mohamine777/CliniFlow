// Disposable synthetic cold-restore drill only. No URL or existing data path accepted.
import { execFileSync } from 'node:child_process';
import {
  randomBytes,
  randomInt,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import pg from 'pg';
import { runMigrations, runSeed } from '@cliniflow/db';
if (process.env.NODE_ENV === 'production' || process.argv.length !== 2)
  throw Error('Synthetic drill only, no arguments');
const dir = mkdtempSync(join(tmpdir(), 'cf-drill-'));
const source = join(dir, 'source'),
  target = join(dir, 'restored'),
  port = randomInt(49152, 64000);
const pw = randomBytes(32).toString('hex'),
  pwfile = join(dir, 'pw');
const url = 'postgres://postgres:' + pw + '@127.0.0.1:' + port + '/postgres';
const run = (bin, args, input) =>
  execFileSync(
    bin === 'tar' ? bin : join(process.env.PG_BIN || '', bin),
    args,
    { input, maxBuffer: 128 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] },
  );
function start(path) {
  run('pg_ctl', [
    '-D',
    path,
    '-l',
    join(dir, 'server.log'),
    '-o',
    `-p ${port} -h 127.0.0.1 -c unix_socket_directories=''`,
    '-w',
    'start',
  ]);
}
function stop(path) {
  if (existsSync(join(path, 'postmaster.pid')))
    run('pg_ctl', ['-D', path, '-m', 'fast', '-w', 'stop']);
}
async function snapshot(seed) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    if (seed) {
      await c.query(`INSERT INTO invoices(clinic_id,appointment_id,number,issued_at,issuer,clinic_name,address,patient_name,ticket)
SELECT clinic_id,id,'DRILL-001',now(),booked_by_user_id,'Synthetic','Demo','Fixture',ticket_number FROM appointments ORDER BY id LIMIT 1`);
      await c.query(
        "INSERT INTO invoice_lines(clinic_id,invoice_id,description,fee,discount) SELECT clinic_id,id,'{}',250000,0 FROM invoices",
      );
    }
    const counts = {};
    for (const table of [
      'patients',
      'appointments',
      'reservations',
      'invoices',
      'invoice_lines',
      'schema_migrations',
    ]) {
      counts[table] = (
        await c.query('SELECT count(*)::int AS n FROM ' + table)
      ).rows[0].n;
      assert.ok(counts[table] > 0, table);
    }
    assert.equal(
      (
        await c.query(
          'SELECT sum(fee-discount)::int AS total FROM invoice_lines JOIN invoices ON invoices.id=invoice_id JOIN appointments ON appointments.id=invoices.appointment_id',
        )
      ).rows[0].total,
      250000,
    );
    return counts;
  } finally {
    await c.end();
  }
}
const key = randomBytes(32),
  nonce = randomBytes(12),
  file = join(dir, 'snapshot.enc');
try {
  writeFileSync(pwfile, pw, { mode: 0o600 });
  run('initdb', [
    '-D',
    source,
    '-U',
    'postgres',
    '-A',
    'scram-sha-256',
    '--pwfile=' + pwfile,
    '--locale=C',
    '-E',
    'UTF8',
  ]);
  rmSync(pwfile);
  start(source);
  process.env.SEED_MODE = 'fixture';
  process.env.DEMO_USER_PASSWORD = randomBytes(24).toString('hex');
  await runMigrations(url);
  await runSeed(url);
  const before = await snapshot(true);
  stop(source);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  writeFileSync(
    file,
    Buffer.concat([
      cipher.update(run('tar', ['-czf', '-', '-C', source, '.'])),
      cipher.final(),
      cipher.getAuthTag(),
    ]),
    { mode: 0o600 },
  );
  const begin = performance.now();
  const blob = readFileSync(file);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(blob.subarray(-16));
  const verified = Buffer.concat([
    decipher.update(blob.subarray(0, -16)),
    decipher.final(),
  ]);
  mkdirSync(target);
  run('tar', ['-xzf', '-', '-C', target], verified);
  start(target);
  const after = await snapshot(false);
  assert.deepEqual(after, before);
  console.log(
    JSON.stringify({
      before,
      after,
      restoreMs: Math.round(performance.now() - begin),
    }),
  );
} catch {
  console.error(
    'Restore drill failed. Check PostgreSQL binaries, extension availability and tar.',
  );
  process.exitCode = 1;
} finally {
  key.fill(0);
  stop(target);
  stop(source);
  rmSync(dir, { recursive: true, force: true });
}
