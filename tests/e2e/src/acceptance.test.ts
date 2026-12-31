import { randomBytes } from 'node:crypto';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { DEMO_IDS, resetTestDatabase, runSeed } from '@cliniflow/db';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(repoRoot, '.env') });

const TEST_MIGRATION_URL =
  process.env.TEST_DATABASE_MIGRATION_URL ??
  'postgresql://cliniflow_owner:cliniflow_local_owner@127.0.0.1:5439/cliniflow_test';
const TEST_APP_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://cliniflow_app:cliniflow_local_app@127.0.0.1:5439/cliniflow_test';
const DEMO_PW =
  process.env.DEMO_USER_PASSWORD ||
  `ephemeral-${randomBytes(12).toString('hex')}`;
const API_PORT = 4099;
const API_BASE = `http://127.0.0.1:${API_PORT}/api/v1`;
const CLOCK_ISO = '2027-01-04T09:00:00+01:00';
const VISIT_DAY = '2027-01-05';

let apiProc: ChildProcess | null = null;

interface ClientSession {
  cookie: string;
  csrfToken: string;
  userId: string;
}

async function waitForHealth(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Test API did not become healthy in time');
}

async function login(identifier: string): Promise<ClientSession> {
  const res = await fetch(`${API_BASE}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: DEMO_PW }),
  });
  assert.equal(res.status, 201, `Expected login 201 for ${identifier}`);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'Missing HttpOnly Set-Cookie header');
  const cookiePair = setCookie.split(';')[0]!;
  const body = (await res.json()) as {
    csrfToken: string;
    user: { id: string };
  };
  return {
    cookie: cookiePair,
    csrfToken: body.csrfToken,
    userId: body.user.id,
  };
}

before(async () => {
  process.env.DEMO_USER_PASSWORD = DEMO_PW;
  process.env.SEED_MODE = 'fixture';
  await resetTestDatabase(TEST_MIGRATION_URL, { seed: true });

  const apiEntry = path.join(repoRoot, 'apps/api/dist/main.js');
  apiProc = spawn(process.execPath, [apiEntry], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: TEST_APP_URL,
      API_PORT: String(API_PORT),
      WEB_ORIGIN: 'http://127.0.0.1:3000',
      TEST_CLOCK_ISO: CLOCK_ISO,
      CSRF_SECRET: 'test-csrf-secret-value',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitForHealth();
});

after(async () => {
  if (apiProc) {
    apiProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
  }
});

beforeEach(async (ctx) => {
  if (
    ctx.name.startsWith('T10:') ||
    ctx.name.startsWith('T11:') ||
    ctx.name.startsWith('T12:') ||
    ctx.name.startsWith('T13:') ||
    ctx.name.startsWith('T14:')
  )
    return; // Continue the T09 arrival in this nested scenario.
  process.env.DEMO_USER_PASSWORD = DEMO_PW;
  process.env.SEED_MODE = 'fixture';
  await resetTestDatabase(TEST_MIGRATION_URL, { seed: true });
});

test('T01: idempotent double seed, health reports non-owner role, login/logout revokes cookie', async () => {
  // Seed a SECOND time to prove zero duplicate rows
  await runSeed(TEST_MIGRATION_URL);

  const owner = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await owner.connect();
  try {
    const users = await owner.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM users',
    );
    const clinics = await owner.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM clinics',
    );
    const slots = await owner.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM slots',
    );
    const appts = await owner.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM appointments',
    );
    assert.equal(users.rows[0]?.cnt, 10);
    assert.equal(clinics.rows[0]?.cnt, 2);
    assert.equal(slots.rows[0]?.cnt, 9);
    assert.equal(appts.rows[0]?.cnt, 2);
  } finally {
    await owner.end();
  }

  const healthRes = await fetch(`${API_BASE}/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as { status: string; dbRole: string };
  assert.equal(health.status, 'ok');
  assert.equal(health.dbRole, 'cliniflow_app');

  const sess = await login('patientOne');
  const meRes = await fetch(`${API_BASE}/sessions/current`, {
    headers: { Cookie: sess.cookie },
  });
  assert.equal(meRes.status, 200);

  // Logout without CSRF must be blocked (403)
  const badLogout = await fetch(`${API_BASE}/sessions/current`, {
    method: 'DELETE',
    headers: { Cookie: sess.cookie },
  });
  assert.equal(badLogout.status, 403);

  // Logout with CSRF succeeds
  const logoutRes = await fetch(`${API_BASE}/sessions/current`, {
    method: 'DELETE',
    headers: { Cookie: sess.cookie, 'X-CSRF-Token': sess.csrfToken },
  });
  assert.equal(logoutRes.status, 200);

  // Revoked cookie fails with 401
  const afterLogout = await fetch(`${API_BASE}/sessions/current`, {
    headers: { Cookie: sess.cookie },
  });
  assert.equal(afterLogout.status, 401);
});

test('T02: strict tenant isolation across clinics, pooled connection reuse, and operator denial', async () => {
  const adminA = await login('adminA');
  const adminB = await login('adminB');
  const operator = await login('operator');

  // Admin A requests B's private patient under Clinic A route -> 404 (not revealed)
  const aAskBPatientInA = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.A}/patients/${DEMO_IDS.patients.B_privatePatient}`,
    { headers: { Cookie: adminA.cookie } },
  );
  assert.equal(aAskBPatientInA.status, 404);

  // Admin A requests B's clinic route -> 403
  const aAskClinicB = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.B}/patients/${DEMO_IDS.patients.B_privatePatient}`,
    { headers: { Cookie: adminA.cookie } },
  );
  assert.equal(aAskClinicB.status, 403);

  // Admin B legitimately reads B's patient (warms pooled connection)
  const bReadsOwn = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.B}/patients/${DEMO_IDS.patients.B_privatePatient}`,
    { headers: { Cookie: adminB.cookie } },
  );
  assert.equal(bReadsOwn.status, 200);

  // Repeat Admin A request after B reused pool -> still 404
  const aAfterB = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.A}/patients/${DEMO_IDS.patients.B_privatePatient}`,
    { headers: { Cookie: adminA.cookie } },
  );
  assert.equal(aAfterB.status, 404);

  // Operator has NO clinical/patient access
  const opAskA = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.A}/patients/${DEMO_IDS.patients.A_synth1}`,
    { headers: { Cookie: operator.cookie } },
  );
  assert.equal(opAskA.status, 403);

  // Direct single-connection pool reuse RLS proof as cliniflow_app (NOBYPASSRLS)
  const singlePool = new pg.Pool({ connectionString: TEST_APP_URL, max: 1 });
  try {
    const c1 = await singlePool.connect();
    await c1.query('BEGIN');
    await c1.query(`SELECT set_config('app.role_context', 'staff', true)`);
    await c1.query(`SELECT set_config('app.user_id', $1, true)`, [
      DEMO_IDS.users.adminB,
    ]);
    await c1.query(`SELECT set_config('app.clinic_id', $1, true)`, [
      DEMO_IDS.clinics.B,
    ]);
    const bRows = await c1.query('SELECT id FROM patients');
    assert.equal(bRows.rowCount, 1);
    assert.equal(bRows.rows[0].id, DEMO_IDS.patients.B_privatePatient);
    await c1.query('COMMIT');
    c1.release();

    // Same physical connection reused with NO tenant context -> 0 rows (deny by default)
    const c2 = await singlePool.connect();
    await c2.query('BEGIN');
    const emptyRows = await c2.query('SELECT id FROM patients');
    assert.equal(emptyRows.rowCount, 0);
    await c2.query('COMMIT');
    c2.release();
  } finally {
    await singlePool.end();
  }
});

test('T03: directory filter shows Tissemsilt cardio 10:30 only (2,500 DZD) and hides unpublished Clinic B', async () => {
  // Temporarily unpublish Clinic B
  const owner = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await owner.connect();
  try {
    await owner.query(
      `UPDATE clinics SET publication_status = 'draft' WHERE id = $1`,
      [DEMO_IDS.clinics.B],
    );
  } finally {
    await owner.end();
  }

  const dirRes = await fetch(
    `${API_BASE}/directory?wilaya=Tissemsilt&specialty=cardiology&date=${VISIT_DAY}`,
  );
  assert.equal(dirRes.status, 200);
  const dir = (await dirRes.json()) as {
    items: Array<{
      affiliationId: string;
      clinicId: string;
      minFeeCentimes: number;
      availableCount: number;
      nextAvailableAt: string;
    }>;
  };
  assert.equal(dir.items.length, 1);
  assert.equal(dir.items[0]!.clinicId, DEMO_IDS.clinics.A);
  assert.equal(dir.items[0]!.minFeeCentimes, 250000);
  assert.equal(dir.items[0]!.availableCount, 1);
  assert.equal(dir.items[0]!.nextAvailableAt, '2027-01-05T09:30:00.000Z'); // 10:30+01:00

  // Direct slots profile for Clinic A shows 10:30 only (no 10:00 break, no 14:00 afternoon)
  const slotsRes = await fetch(
    `${API_BASE}/affiliations/${DEMO_IDS.affiliations.A_D1}/slots?date=${VISIT_DAY}`,
  );
  assert.equal(slotsRes.status, 200);
  const slotsData = (await slotsRes.json()) as {
    slots: Array<{ slotId: string; startsAt: string; feeCentimes: number }>;
  };
  assert.equal(slotsData.slots.length, 1);
  assert.equal(slotsData.slots[0]!.slotId, DEMO_IDS.slots.A_D1_1030);
  assert.equal(slotsData.slots[0]!.feeCentimes, 250000);

  // Hidden Clinic B absent from both unfiltered directory AND direct public profile
  const allRes = await fetch(`${API_BASE}/directory`);
  const allDir = (await allRes.json()) as {
    items: Array<{ clinicId: string }>;
  };
  assert.equal(
    allDir.items.some((i) => i.clinicId === DEMO_IDS.clinics.B),
    false,
  );

  const bDirect = await fetch(
    `${API_BASE}/affiliations/${DEMO_IDS.affiliations.B_D1}/slots?date=${VISIT_DAY}`,
  );
  assert.equal(bDirect.status, 404);
});

test('T04: concurrent booking for the last seat yields exactly one 201 (C-024) and one 409 SLOT_TAKEN', async () => {
  const p1 = await login('patientOne');
  const p2 = await login('patientTwo');

  const payload = JSON.stringify({
    slotId: DEMO_IDS.slots.A_D1_1030,
    serviceId: DEMO_IDS.services.A_cardio,
  });

  const [r1, r2] = await Promise.all([
    fetch(`${API_BASE}/me/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: p1.cookie,
        'X-CSRF-Token': p1.csrfToken,
        'Idempotency-Key': 'race-p1-key-001',
      },
      body: payload,
    }),
    fetch(`${API_BASE}/me/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: p2.cookie,
        'X-CSRF-Token': p2.csrfToken,
        'Idempotency-Key': 'race-p2-key-002',
      },
      body: payload,
    }),
  ]);

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const winnerRes = r1.status === 201 ? r1 : r2;
  const loserRes = r1.status === 409 ? r1 : r2;
  const winnerSession = r1.status === 201 ? p1 : p2;

  const winnerBody = (await winnerRes.json()) as {
    id: string;
    ticketNumber: string;
    status: string;
  };
  assert.equal(winnerBody.status, 'confirmed');
  assert.equal(winnerBody.ticketNumber, 'C-024');

  const loserBody = (await loserRes.json()) as { code: string };
  assert.equal(loserBody.code, 'SLOT_TAKEN');

  // Verify exactly 3 occupied seats total in Clinic A morning shift
  const owner = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await owner.connect();
  try {
    const cnt = await owner.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM appointments
       WHERE shift_id = $1 AND status NOT IN ('canceled','moved')`,
      [DEMO_IDS.shifts.A_D1_morning],
    );
    assert.equal(cnt.rows[0]?.cnt, 3);
  } finally {
    await owner.end();
  }

  // Winner sees booking in My visits
  const visitsRes = await fetch(`${API_BASE}/me/bookings`, {
    headers: { Cookie: winnerSession.cookie },
  });
  const visits = (await visitsRes.json()) as {
    items: Array<{ id: string; ticketNumber: string }>;
  };
  assert.equal(visits.items.length, 1);
  assert.equal(visits.items[0]!.ticketNumber, 'C-024');
});

test('T05: idempotent booking replay, unauthorized cancel denied, double cancel blocked, slot reopens once', async () => {
  const p1 = await login('patientOne');
  const p2 = await login('patientTwo');
  const payload = JSON.stringify({
    slotId: DEMO_IDS.slots.A_D1_1030,
    serviceId: DEMO_IDS.services.A_cardio,
  });

  const first = await fetch(`${API_BASE}/me/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p1.cookie,
      'X-CSRF-Token': p1.csrfToken,
      'Idempotency-Key': 'idem-replay-key-001',
    },
    body: payload,
  });
  assert.equal(first.status, 201);
  const b1 = (await first.json()) as {
    id: string;
    ticketNumber: string;
    revision: number;
  };

  // Replay with SAME Idempotency-Key
  const replay = await fetch(`${API_BASE}/me/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p1.cookie,
      'X-CSRF-Token': p1.csrfToken,
      'Idempotency-Key': 'idem-replay-key-001',
    },
    body: payload,
  });
  assert.equal(replay.status, 201);
  const b2 = (await replay.json()) as { id: string; ticketNumber: string };
  assert.equal(b2.id, b1.id);
  assert.equal(b2.ticketNumber, b1.ticketNumber);

  // Another user CANNOT cancel it
  const otherCancel = await fetch(`${API_BASE}/me/bookings/${b1.id}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p2.cookie,
      'X-CSRF-Token': p2.csrfToken,
    },
    body: JSON.stringify({ revision: b1.revision }),
  });
  assert.equal(otherCancel.status, 404);

  // Owner cancels once -> 200
  const cancel1 = await fetch(`${API_BASE}/me/bookings/${b1.id}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p1.cookie,
      'X-CSRF-Token': p1.csrfToken,
      'Idempotency-Key': 'cancel-once-key',
    },
    body: JSON.stringify({ revision: b1.revision }),
  });
  assert.equal(cancel1.status, 200);

  // Slot reopens immediately
  const slotsAfter = await fetch(
    `${API_BASE}/affiliations/${DEMO_IDS.affiliations.A_D1}/slots?date=${VISIT_DAY}`,
  );
  const slotsData = (await slotsAfter.json()) as {
    slots: Array<{ slotId: string }>;
  };
  assert.equal(slotsData.slots.length, 1);
  assert.equal(slotsData.slots[0]!.slotId, DEMO_IDS.slots.A_D1_1030);

  // Second cancel with a new key fails with 409 ALREADY_CANCELED
  const cancel2 = await fetch(`${API_BASE}/me/bookings/${b1.id}/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p1.cookie,
      'X-CSRF-Token': p1.csrfToken,
      'Idempotency-Key': 'cancel-twice-key',
    },
    body: JSON.stringify({ revision: b1.revision + 1 }),
  });
  assert.equal(cancel2.status, 409);
  const cancel2Body = (await cancel2.json()) as { code: string };
  assert.equal(cancel2Body.code, 'ALREADY_CANCELED');
});

test('T06: cross-clinic D1 overlap rejected without leaking Clinic A; adjacent time permitted; DB exclusion enforced', async () => {
  const p1 = await login('patientOne');
  const adminB = await login('adminB');

  // PatientOne books D1 at Clinic A for 10:30–11:00
  const bookRes = await fetch(`${API_BASE}/me/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: p1.cookie,
      'X-CSRF-Token': p1.csrfToken,
      'Idempotency-Key': 't06-book-a-1030',
    },
    body: JSON.stringify({
      slotId: DEMO_IDS.slots.A_D1_1030,
      serviceId: DEMO_IDS.services.A_cardio,
    }),
  });
  assert.equal(bookRes.status, 201);

  // Admin B attempts overlapping session for D1 at 10:30–11:00
  const overlapRes = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.B}/shifts`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminB.cookie,
        'X-CSRF-Token': adminB.csrfToken,
      },
      body: JSON.stringify({
        affiliationId: DEMO_IDS.affiliations.B_D1,
        roomId: DEMO_IDS.rooms.B_02,
        localDate: VISIT_DAY,
        startsAt: '2027-01-05T10:30:00+01:00',
        endsAt: '2027-01-05T11:00:00+01:00',
        durationMinutes: 30,
        cap: 1,
      }),
    },
  );
  assert.equal(overlapRes.status, 409);
  const overlapText = await overlapRes.text();
  assert.match(overlapText, /PRACTITIONER_CONFLICT/);
  // Must NOT disclose Clinic A name or ID
  assert.equal(overlapText.includes('Atlas'), false);
  assert.equal(overlapText.includes(DEMO_IDS.clinics.A), false);

  // Adjacent time (11:00–11:30) IS permitted
  const adjRes = await fetch(
    `${API_BASE}/clinics/${DEMO_IDS.clinics.B}/shifts`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminB.cookie,
        'X-CSRF-Token': adminB.csrfToken,
      },
      body: JSON.stringify({
        affiliationId: DEMO_IDS.affiliations.B_D1,
        roomId: DEMO_IDS.rooms.B_02,
        localDate: VISIT_DAY,
        startsAt: '2027-01-05T11:00:00+01:00',
        endsAt: '2027-01-05T11:30:00+01:00',
        durationMinutes: 30,
        cap: 1,
      }),
    },
  );
  assert.equal(adjRes.status, 201);

  // Direct DB btree_gist exclusion constraint proof (must raise 23P01)
  const owner = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await owner.connect();
  try {
    await assert.rejects(
      async () => {
        await owner.query(
          `INSERT INTO reservations (id, resource_id, clinic_id, start_at, end_at, kind, active)
           VALUES (gen_random_uuid(), $1, $2, '2027-01-05T10:30:00+01:00'::timestamptz, '2027-01-05T11:00:00+01:00'::timestamptz, 'appointment', true)`,
          [DEMO_IDS.resources.practitioner_D1, DEMO_IDS.clinics.B],
        );
      },
      (err: unknown) => (err as { code?: string }).code === '23P01',
    );
  } finally {
    await owner.end();
  }
});

test('Workspace agenda respects practitioner and clinic boundaries', async () => {
  async function overview(user: string, clinic: string) {
    const session = await login(user);
    return fetch(`${API_BASE}/clinics/${clinic}/overview`, {
      headers: { Cookie: session.cookie },
    });
  }
  const { A, B } = DEMO_IDS.clinics;
  for (const account of ['adminA', 'receptionA', 'doctorD1']) {
    const response = await overview(account, A);
    assert.equal(response.status, 200);
    const data = (await response.json()) as {
      upcoming: Record<string, unknown>[];
    };
    assert.equal(data.upcoming.length, 2);
    for (const row of data.upcoming) {
      assert.deepEqual(Object.keys(row).sort(), [
        'practitioner',
        'room',
        'start',
      ]);
      assert.equal(row.room, '04');
    }
  }
  for (const [user, clinic] of [
    ['doctorD2', A],
    ['doctorD1', B],
  ] as const) {
    const response = await overview(user, clinic);
    assert.equal(response.status, 200);
    assert.deepEqual(
      ((await response.json()) as { upcoming: unknown[] }).upcoming,
      [],
    );
  }
  assert.equal((await overview('receptionA', B)).status, 403);
  assert.equal((await overview('patientOne', A)).status, 403);
});

const deskPath = '/clinics/' + DEMO_IDS.clinics.A;
async function send(
  path: string,
  body: unknown,
  s?: ClientSession,
  base = API_BASE,
) {
  return fetch(base + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': randomBytes(16).toString('hex'),
      ...(s ? { Cookie: s.cookie, 'x-csrf-token': s.csrfToken } : {}),
    },
    body: JSON.stringify(body),
  });
}
async function ok<T>(response: Promise<Response>): Promise<T> {
  const res = await response;
  assert.equal(
    res.status,
    201,
    res.ok ? 'Unexpected status' : await res.text(),
  );
  return (await res.json()) as T;
}
async function dataFor(s: ClientSession) {
  const response = await fetch(API_BASE + deskPath + '/operations', {
    headers: { Cookie: s.cookie },
  });
  assert.equal(response.status, 200);
  return (await response.json()) as {
    members: { id: string; name: string }[];
    doctors: { id: string }[];
    slots: { id: string; service: string; channel: string }[];
  };
}
test('T07: account activation, revocation, scoped suspension and doctor provisioning', async () => {
  const admin = await login('adminA'),
    reception = await login('receptionA');
  const invite = deskPath + '/invitations';
  const details = { name: 'New secretary', role: 'secretary' };
  assert.equal((await send(invite, details, reception)).status, 403);
  const { code } = await ok<{ code: string }>(send(invite, details, admin));
  const credentials = { code, identifier: 'newReception', password: DEMO_PW };
  await ok(send('/activations', credentials));
  assert.equal((await send('/activations', credentials)).status, 404);
  const active = await login('newReception');
  await dataFor(active);
  const id = (await dataFor(admin)).members.find(
    (m) => m.name === details.name,
  )!.id;
  await ok(send(deskPath + '/members', { id, status: 'suspended' }, admin));
  assert.equal(
    (await send(deskPath + '/patients', { fullName: 'Test Person' }, active))
      .status,
    403,
  );
  const doctor = await ok<{ code: string }>(
    send(
      invite,
      {
        name: 'Test doctor',
        role: 'doctor',
        specialty: 'cardiology',
        fee: 220000,
      },
      admin,
    ),
  );
  await ok(
    send('/activations', {
      ...credentials,
      code: doctor.code,
      identifier: 'newDoctor',
    }),
  );
  assert.equal((await dataFor(await login('newDoctor'))).doctors.length, 1);
});
test('T08: reserved seat, break, blocked edits, walk-in and later activation without duplicate records', async () => {
  const d = await login('doctorD1'),
    reception = await login('receptionA');
  const shift = {
    affiliationId: DEMO_IDS.affiliations.A_D1,
    roomId: DEMO_IDS.rooms.A_04,
    localDate: '2027-01-06',
    startsAt: '2027-01-06T08:00:00+01:00',
    endsAt: '2027-01-06T09:30:00+01:00',
    durationMinutes: 30,
    breaks: [
      {
        startsAt: '2027-01-06T08:30:00+01:00',
        endsAt: '2027-01-06T09:00:00+01:00',
      },
    ],
    cap: 2,
    reservedCount: 1,
  };
  assert.equal(
    (await send(deskPath + '/shifts', shift, await login('doctorD2'))).status,
    404,
  );
  const batch = await ok<{ series: { id: string }[] }>(
    send(deskPath + '/shifts', { ...shift, weeks: 2 }, d),
  );
  assert.equal(batch.series.length, 2);
  await ok(send(deskPath + '/shifts/close', { id: batch.series[1]!.id }, d));
  const created = await ok<{ id: string; slotIds: string[] }>(
    send(deskPath + '/shifts', { ...shift, replaceId: batch.series[0]!.id }, d),
  );
  assert.equal(created.slotIds.length, 2);
  assert.equal((await send(deskPath + '/shifts', shift, d)).status, 409);
  const slot = (await dataFor(reception)).slots.find(
    (x) => x.id === created.slotIds[1],
  )!;
  assert.equal(slot.channel, 'reserved_walk_in');
  const book = { serviceId: slot.service, slotId: slot.id };
  assert.equal(
    (await send('/me/bookings', book, await login('patientOne'))).status,
    404,
  );
  const person = { fullName: 'Sample visitor', phone: '00000000' };
  const p = await ok<{ id: string }>(
    send(deskPath + '/patients', person, reception),
  );
  const other = await ok<{ id: string }>(
    send(deskPath + '/patients', person, reception),
  );
  assert.notEqual(p.id, other.id);
  const visit = await ok<{ id: string }>(
    send(
      deskPath + '/bookings',
      { ...book, patientId: p.id, source: 'walk_in' },
      reception,
    ),
  );
  assert.equal(
    (await send(deskPath + '/shifts/close', { id: created.id }, d)).status,
    409,
  );
  const issue = () =>
    ok<{ code: string; id: string }>(
      send(
        deskPath + '/invitations',
        { role: 'patient', patientId: p.id, verified: true },
        reception,
      ),
    );
  const expired = await issue();
  const owner = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await owner.connect();
  try {
    await owner.query(
      "UPDATE activation_invites SET expires_at=now()-interval '1 minute' WHERE id=$1",
      [expired.id],
    );
  } finally {
    await owner.end();
  }
  const activate = (code: string) =>
    send('/activations', {
      code,
      identifier: 'visitorDemo',
      password: DEMO_PW,
    });
  assert.equal((await activate(expired.code)).status, 404);
  await ok(activate((await issue()).code));
  const visitor = await login('visitorDemo');
  await ok(send('/tickets', { appointmentId: visit.id }, visitor));
});
test('T09: rotate QR and atomically admit only once at the right clinic, five minutes late', async (t) => {
  const patient = await login('patientOne'),
    staff = await login('receptionA');
  const visit = await ok<{ id: string }>(
    send(
      '/me/bookings',
      {
        slotId: DEMO_IDS.slots.A_D1_1030,
        serviceId: DEMO_IDS.services.A_cardio,
      },
      patient,
    ),
  );
  const issue = () =>
    ok<{ token: string; number: string }>(
      send('/tickets', { appointmentId: visit.id }, patient),
    );
  const first = await issue(),
    pass = await issue();
  assert.equal(pass.number, 'C-024');
  assert.equal(
    (
      await send(
        '/tickets',
        { appointmentId: visit.id },
        await login('patientTwo'),
      )
    ).status,
    404,
  );
  const check = deskPath + '/check-ins';
  assert.equal((await send(check, { token: first.token }, staff)).status, 404);
  assert.equal(
    (
      await send(
        '/clinics/' + DEMO_IDS.clinics.B + '/check-ins',
        { token: pass.token },
        await login('adminB'),
      )
    ).status,
    404,
  );
  assert.equal((await send(check, { token: pass.token }, staff)).status, 409);
  const base = 'http://127.0.0.1:4101/api/v1';
  const later = spawn(
    process.execPath,
    [path.join(repoRoot, 'apps/api/dist/main.js')],
    {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: TEST_APP_URL,
        API_PORT: '4101',
        TEST_CLOCK_ISO: '2027-01-05T10:35:00+01:00',
        CSRF_SECRET: 'test-csrf-secret-value',
      },
      stdio: 'ignore',
    },
  );
  try {
    for (let i = 0; i < 40; i++) {
      if (
        await fetch(base + '/health')
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const l = await send(
      '/sessions',
      { identifier: 'receptionA', password: DEMO_PW },
      undefined,
      base,
    );
    const next = {
      ...staff,
      cookie: l.headers.get('set-cookie')!.split(';')[0]!,
      csrfToken: ((await l.json()) as ClientSession).csrfToken,
    };
    const results = await Promise.all(
      [1, 2].map(() => send(check, { token: pass.token }, next, base)),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.deepEqual(await results.find((r) => r.ok)!.json(), {
      number: 'C-024',
      lateMinutes: 5,
      status: 'waiting',
    });
    const sign = async (identifier: string) => {
      const r = await send(
        '/sessions',
        { identifier, password: DEMO_PW },
        undefined,
        base,
      );
      return {
        ...staff,
        cookie: r.headers.get('set-cookie')!.split(';')[0]!,
        csrfToken: ((await r.json()) as ClientSession).csrfToken,
      };
    };
    const doctor = await sign('doctorD1'),
      admin = await sign('adminA'),
      owner = await sign('patientOne');
    const get = (path: string, s: ClientSession) =>
      fetch(base + path, { headers: { Cookie: s.cookie } });
    const post = (path: string, data: object, s = doctor) =>
      send(deskPath + path, data, s, base);
    const call = () => post('/queue/next', { expected: visit.id });
    const board = async () => {
      const res = await get(deskPath + '/queue', doctor);
      assert.equal(res.status, 200);
      const v = (
        (await res.json()) as {
          visits: { id: string; revision: number; status: string }[];
        }
      ).visits.find((x) => x.id === visit.id);
      assert.ok(v);
      return v;
    };
    const act = async (action: string, reason?: string, s = doctor) =>
      post(
        '/visits/' + visit.id + '/actions',
        { action, reason, revision: (await board()).revision },
        s,
      );
    await t.test(
      'T11: break blocks calls, only assigned physician can review with reason',
      async () => {
        await ok(post('/queue/state', { state: 'break' }));
        assert.equal((await call()).status, 409);
        await ok(post('/queue/state', { state: 'available' }));
        const personal = '/me/queue/' + visit.id;
        assert.equal(
          (await get(personal, await sign('patientTwo'))).status,
          404,
        );
        await ok(send(personal + '/request', {}, owner, base));
        assert.equal((await act('approve', 'review', next)).status, 403);
        assert.equal(
          (await act('approve', 'review', await sign('doctorD2'))).status,
          409,
        );
        assert.equal((await act('approve')).status, 409);
        await ok(act('approve', 'review'));
        assert.deepEqual(await (await get(personal, owner)).json(), {
          priority: 'approved',
          ahead: 0,
          status: 'waiting',
        });
        const c = new pg.Client({ connectionString: TEST_MIGRATION_URL });
        await c.connect();
        try {
          assert.equal(
            (
              await c.query(
                "SELECT FROM audit_events WHERE object_id=$1 AND action='queue.approve' AND reason_code='review'",
                [visit.id],
              )
            ).rowCount,
            1,
          );
        } finally {
          await c.end();
        }
      },
    );
    await t.test(
      'T10: concurrent calls, isolated reconnect, explicit recall and screen revocation',
      async () => {
        const { code } = await ok<{ code: string }>(
          post('/display/pair', { revoke: false }, admin),
        );
        const snapshot = (clinic = deskPath) =>
          fetch(base + clinic + '/display/snapshot', {
            headers: { 'x-screen-key': code.split('.')[1]! },
          });
        assert.equal(
          (await snapshot('/clinics/' + DEMO_IDS.clinics.B)).status,
          403,
        );
        const both = await Promise.all([call(), call()]);
        assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
        const data = (await (await snapshot()).json()) as {
          sequence: number;
        }[];
        assert.deepEqual(data, [
          {
            number: 'C-024',
            room: '04',
            sequence: data[0]?.sequence,
            status: 'called',
          },
        ]);
        assert.deepEqual(await (await snapshot()).json(), data);
        const recall = await ok<{ sequence: number }>(act('recall'));
        assert.ok(recall.sequence > data[0]!.sequence);
        await ok(act('start'));
        assert.deepEqual(await (await snapshot()).json(), []);
        await ok(act('complete'));
        await ok(post('/display/pair', { revoke: true }, admin));
        assert.equal((await snapshot()).status, 403);
      },
    );
    await t.test(
      'T12: invoice snapshot, concurrent retry, read-only printing, settlement and linked reversal',
      async () => {
        type Bill = {
          id: string;
          total: number;
          balance: number;
          entries: { id: string }[];
        };
        const invoice = { appointmentId: visit.id };
        assert.equal((await post('/invoices', invoice, doctor)).status, 403);
        assert.equal(
          (
            await post(
              '/invoices',
              { ...invoice, discount: 50, reason: 'demo' },
              next,
            )
          ).status,
          403,
        );
        const bill = await ok<Bill>(post('/invoices', invoice, next));
        assert.equal(bill.total, 250000);
        assert.equal((await post('/invoices', invoice, admin)).status, 409);
        const path = '/invoices/' + bill.id;
        assert.equal(
          (
            await get(
              '/clinics/' + DEMO_IDS.clinics.B + path,
              await sign('adminB'),
            )
          ).status,
          404,
        );
        assert.equal((await get(deskPath + path, owner)).status, 403);
        const key = randomBytes(18).toString('hex');
        const pay = (amount = 100000) =>
          fetch(base + deskPath + path + '/payments', {
            method: 'POST',
            headers: {
              cookie: next.cookie,
              'x-csrf-token': next.csrfToken,
              'content-type': 'application/json',
              'idempotency-key': key,
            },
            body: JSON.stringify({
              method: 'cash',
              amount,
              expectedBalance: 250000,
            }),
          });
        const [partial, retry] = await Promise.all([
          ok<Bill>(pay()),
          ok<Bill>(pay()),
        ]);
        assert.deepEqual(partial, retry);
        assert.equal(partial.balance, 150000);
        assert.equal((await pay(1)).status, 409);
        for (let i = 0; i < 2; i++)
          assert.deepEqual(
            await (await get(deskPath + path, next)).json(),
            partial,
          );
        const finish = (amount: number) =>
          post(
            path + '/payments',
            { amount, method: 'card', expectedBalance: 150000 },
            next,
          );
        assert.equal((await finish(150001)).status, 409);
        const attempts = await Promise.all([finish(150000), finish(150000)]);
        assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
        const full = (await attempts.find((r) => r.ok)!.json()) as Bill;
        assert.equal(full.balance, 0);
        assert.equal(full.entries.length, 2);
        const report = deskPath + '/reports/daily?day=';
        assert.equal((await get(report + VISIT_DAY, next)).status, 403);
        const summary = async (day = VISIT_DAY) =>
          (await get(report + day, admin)).json() as Promise<{
            outstanding: number;
            net: number;
            received: number;
            reversed: number;
            count: number;
            billed: number;
          }>;
        assert.equal((await summary()).net, 250000);
        assert.equal((await summary('2027-01-04')).net, 0);
        const cancel = {
          paymentId: partial.entries[0]!.id,
          reason: 'Synthetic correction',
        };
        assert.equal(
          (await post(path + '/reversals', cancel, next)).status,
          403,
        );
        assert.equal(
          (await ok<Bill>(post(path + '/reversals', cancel, admin))).balance,
          100000,
        );
        assert.equal(
          (await post(path + '/reversals', cancel, admin)).status,
          409,
        );
        const r = await summary();
        assert.equal(r.outstanding, 100000);
        assert.deepEqual(
          [r.count, r.billed, r.received, r.reversed, r.net],
          [1, 250000, 250000, 100000, 150000],
        );
      },
    );
    const chartPath = '/encounters/' + visit.id;
    await t.test(
      'T13: care scope, immutable amendments, explicit review, patient-only documents and withdrawal',
      async () => {
        for (const actor of [next, admin, owner])
          assert.equal((await get(deskPath + chartPath, actor)).status, 403);
        assert.equal(
          (await get(deskPath + chartPath, await sign('doctorD2'))).status,
          404,
        );
        const draft = {
          kind: 'note',
          history: 'demo',
          observations: 'fixture',
          assessment: 'synthetic',
          plan: 'draft',
        };
        const save = (previous: number, body: object) =>
          post('/encounters', {
            visit: visit.id,
            previous,
            draft: body,
            ...(previous ? { reason: 'correction' } : {}),
          });
        const first = await ok<{ id: string }>(save(0, draft));
        await ok(save(1, { ...draft, plan: 'amended' }));
        assert.equal((await save(1, draft)).status, 409);
        const release = (versionId: string) =>
          post(chartPath + '/release', { versionId, reviewed: true });
        assert.equal((await release(first.id)).status, 409);
        const chart = (await (
          await get(deskPath + chartPath, doctor)
        ).json()) as { history: { version: number }[] };
        assert.deepEqual(
          chart.history.map((x) => x.version),
          [2, 1],
        );
        const rx = {
          kind: 'prescription',
          medication: 'Demo only',
          instructions: 'Placeholder',
          duration: 'Fixture',
        };
        const version = await ok<{ id: string }>(save(0, rx));
        const mine = '/me/documents';
        assert.deepEqual(await (await get(mine, owner)).json(), []);
        const published = await ok<{ id: string }>(release(version.id));
        const file = mine + '/' + published.id;
        for (const s of [next, admin, await sign('patientTwo')])
          assert.equal((await get(file, s)).status, 404);
        assert.deepEqual(
          ((await (await get(file, owner)).json()) as { content: object })
            .content,
          rx,
        );
        const revised = await ok<{ id: string }>(
          save(1, { ...rx, medication: 'Revised demo' }),
        );
        assert.equal((await get(file, owner)).status, 200);
        const current = await ok<{ id: string }>(release(revised.id));
        assert.equal((await get(file, owner)).status, 404);
        await ok(post(chartPath + '/withdraw', { document: current.id }));
        assert.deepEqual(await (await get(mine, owner)).json(), []);
      },
    );
    await t.test(
      'T14: theatre resources booked atomically, equipment-only conflict, cleanup and cancellation',
      async () => {
        const d = (await (await get(deskPath + chartPath, doctor)).json()) as {
          resources: { id: string; role: string }[];
        };
        const resource = (r: string) =>
          d.resources.find((x) => x.role === r)!.id;
        const plan = {
          visit: visit.id,
          plan: 'Demo only',
          start: '2027-01-06T12:00:00+01:00',
          minutes: 60,
          preparation: 15,
          cleanup: 20,
          theatre: resource('theatre'),
          equipment: resource('equipment'),
          anesthesia: resource('anesthesia'),
        };
        const schedule = () => post('/surgeries', plan);
        assert.equal((await post('/surgeries', plan, next)).status, 403);
        const client = new pg.Client({ connectionString: TEST_MIGRATION_URL });
        await client.connect();
        try {
          const blocked = (
            await client.query(
              `INSERT INTO reservations(id,resource_id,clinic_id,start_at,end_at,kind) VALUES(gen_random_uuid(),$1,$2,'2027-01-06 13:10+01','2027-01-06 13:20+01','exception') RETURNING id`,
              [plan.equipment, DEMO_IDS.clinics.A],
            )
          ).rows[0];
          assert.equal((await schedule()).status, 409);
          const blocks = async () =>
            (
              await client.query(
                "SELECT FROM reservations WHERE kind='surgery_block' AND active",
              )
            ).rowCount;
          assert.equal(await blocks(), 0);
          assert.equal(
            (await client.query('SELECT FROM surgeries')).rowCount,
            0,
          );
          await client.query(
            'UPDATE reservations SET active=false WHERE id=$1',
            [blocked.id],
          );
          const s = await ok<{ id: string }>(schedule());
          assert.equal(await blocks(), 4);
          assert.equal((await schedule()).status, 409);
          assert.equal(
            (
              await client.query(
                "SELECT FROM reservations WHERE surgery_id=$1 AND start_at='2027-01-06 11:45+01' AND end_at='2027-01-06 13:20+01'",
                [s.id],
              )
            ).rowCount,
            4,
          );
          await ok(
            post('/surgeries/' + s.id + '/cancel', {
              reason: 'Synthetic test',
            }),
          );
          assert.equal(await blocks(), 0);
        } finally {
          await client.end();
        }
      },
    );
  } finally {
    later.kill('SIGTERM');
  }
});

async function readMarket<T>(path: string, s: ClientSession) {
  const response = await fetch(API_BASE + path, {
    headers: { Cookie: s.cookie },
  });
  assert.equal(response.status, 200, path);
  return (await response.json()) as T;
}
test('T16: failed move preserves original, successful move offers old seat exclusively and expires to next', async () => {
  const [p, q, r, doctor] = (await Promise.all(
    ['patientOne', 'patientTwo', 'adminB', 'doctorD1'].map(login),
  )) as [ClientSession, ClientSession, ClientSession, ClientSession];
  const shift = await ok<{ slotIds: string[] }>(
    send(
      deskPath + '/shifts',
      {
        affiliationId: DEMO_IDS.affiliations.A_D1,
        roomId: DEMO_IDS.rooms.A_04,
        localDate: '2027-01-04',
        startsAt: '2027-01-04T13:00:00+01:00',
        endsAt: '2027-01-04T14:00:00+01:00',
        cap: 2,
        mode: 'hybrid',
        reservedCount: 1,
        durationMinutes: 30,
      },
      doctor,
    ),
  );
  const seat = {
    slotId: DEMO_IDS.slots.A_D1_1030,
    serviceId: DEMO_IDS.services.A_cardio,
  };
  const original = await ok<{ id: string }>(send('/me/bookings', seat, p));
  const move = '/me/bookings/' + original.id + '/reschedule';
  const a = await ok<{ id: string }>(send('/me/waitlist', seat, q)),
    b = await ok<{ id: string }>(send('/me/waitlist', seat, r));
  assert.equal(
    (
      await send(
        move,
        { ...seat, slotId: DEMO_IDS.slots.A_D1_0900, revision: 1 },
        p,
      )
    ).status,
    409,
  );
  assert.equal(
    (await readMarket<{ status: string }>('/me/bookings/' + original.id, p))
      .status,
    'confirmed',
  );
  const options = await readMarket<{ slot: string }[]>(
    '/me/bookings/' + original.id + '/options',
    p,
  );
  assert.ok(options.some((x) => x.slot === shift.slotIds[0]));
  const fresh = await ok<{ id: string }>(
    send(move, { ...seat, slotId: shift.slotIds[0], revision: 1 }, p),
  );
  assert.equal(
    (await readMarket<{ status: string }>('/me/bookings/' + original.id, p))
      .status,
    'moved',
  );
  const updates = (s: ClientSession) =>
    readMarket<{
      entries: { state: string }[];
      reminders: { id: string }[];
      shared: { relative: string }[];
    }>('/me/updates', s);
  assert.equal((await updates(q)).entries[0]?.state, 'offered');
  assert.equal((await updates(r)).entries[0]?.state, 'waiting');
  assert.equal((await send('/me/bookings', seat, p)).status, 409);
  const claim = (id: string, s: ClientSession) =>
    send('/me/waitlist/' + id + '/claim', {}, s);
  assert.equal((await claim(b.id, r)).status, 409);
  const db = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await db.connect();
  try {
    await db.query('UPDATE wait_entries SET until_at=$1 WHERE id=$2', [
      CLOCK_ISO,
      a.id,
    ]);
  } finally {
    await db.end();
  }
  assert.equal((await updates(r)).entries[0]?.state, 'offered');
  assert.equal((await claim(a.id, q)).status, 409);
  await ok(claim(b.id, r));
  assert.equal((await updates(p)).reminders.length, 0);
  await ok(send('/me/reminders', { enabled: true }, p));
  assert.equal((await updates(p)).reminders[0]?.id, fresh.id);
  const invite = await ok<{ id: string }>(
    send('/me/family', { identifier: 'patientTwo', consent: true }, p),
  );
  const path = '/me/family/' + invite.id;
  assert.equal((await updates(q)).shared.length, 0);
  assert.equal((await send(path, { accept: true }, r)).status, 404);
  await ok(send(path, { accept: true }, q));
  assert.equal((await updates(q)).shared.length, 1);
  assert.equal(
    (await send('/me/bookings/' + fresh.id + '/cancel', { revision: 1 }, q))
      .status,
    404,
  );
  await ok(send(path, { accept: false }, p));
  assert.deepEqual((await updates(q)).shared, []);
});
test('M6: operator review provisions a single clinic, rejects duplicate decisions, restricts analytics', async () => {
  const p = await login('patientOne'),
    op = await login('operator'),
    a = await login('adminA');
  const apply = (name: string) =>
    ok<{ id: string }>(
      send(
        '/clinic-requests',
        { name, address: 'Demo road', wilaya: 'Oran', commune: 'Oran' },
        p,
      ),
    );
  const decide = (id: string, who: ClientSession, approve = true) =>
    send(
      '/clinic-requests/' + id + '/review',
      { approve, reason: 'Test review' },
      who,
    );
  const x = await apply('Test clinic');
  assert.equal((await decide(x.id, a)).status, 403);
  const result = await ok<{ clinic: string }>(decide(x.id, op));
  assert.ok(result.clinic);
  assert.equal((await decide(x.id, op)).status, 409);
  await ok(decide((await apply('Second demo')).id, op, false));
  const report = '/clinics/' + result.clinic + '/analytics?days=7';
  assert.equal((await readMarket<unknown[]>(report, p)).length, 7);
  assert.equal(
    (await fetch(API_BASE + report, { headers: { Cookie: op.cookie } })).status,
    403,
  );
  const db = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await db.connect();
  try {
    await db.query(
      "UPDATE memberships SET status='suspended' WHERE clinic_id=$1",
      [result.clinic],
    );
  } finally {
    await db.end();
  }
  assert.equal(
    (await fetch(API_BASE + report, { headers: { Cookie: p.cookie } })).status,
    403,
  );
});
test('Self signup, clinic doctor lifecycle and invite rotation', async () => {
  const patient = {
    name: 'Test Patient',
    identifier: 'selftest',
    password: randomBytes(16).toString('hex'),
    locale: 'ar',
  };
  await ok(send('/signup', patient));
  assert.equal((await send('/signup', patient)).status, 409);
  assert.ok(
    !(
      await send('/signup', {
        ...patient,
        identifier: 'fakeAdmin',
        role: 'clinic_admin',
      })
    ).ok,
  );
  const session = await ok<{ memberships: unknown[]; isOperator: boolean }>(
    send('/sessions', {
      identifier: patient.identifier,
      password: patient.password,
    }),
  );
  assert.deepEqual(session.memberships, []);
  assert.equal(session.isOperator, false);
  const admin = await login('adminA'),
    path = deskPath + '/doctors',
    profile = { name: 'Doctor New', specialty: 'cardiology', fee: 200000 },
    identifier = 'newClinicDoctor';
  assert.equal(
    (await send(path, { ...profile, identifier }, await login('receptionA')))
      .status,
    403,
  );
  const created = await ok<{ code: string; id: string }>(
    send(path, { ...profile, identifier }, admin),
  );
  const route = path + '/' + created.id;
  const { code } = await ok<{ code: string }>(
    send(route, { action: 'reissue' }, admin),
  );
  const activate = (code: string, user = identifier) =>
    send('/activations', { identifier: user, password: DEMO_PW, code });
  assert.equal((await activate(created.code)).status, 404);
  assert.equal((await activate(code, 'wrongUser')).status, 404);
  await ok(activate(code));
  const doctor = await login(identifier);
  const list = async () =>
    (
      await readMarket<{
        members: { id: string; service: string; fee: number; name: string }[];
      }>(deskPath + '/operations', admin)
    ).members.find((m) => m.id === created.id);
  await ok(
    send(
      route,
      {
        ...profile,
        action: 'edit',
        serviceId: (await list())!.service,
        name: 'New Alias',
        fee: 123400,
      },
      admin,
    ),
  );
  assert.equal((await list())?.fee, 123400);
  assert.equal((await list())?.name, 'New Alias');
  await ok(send(route, { action: 'remove' }, admin));
  assert.equal(await list(), undefined);
  assert.ok(
    !(
      await send(
        deskPath + '/members',
        { id: created.id, status: 'active' },
        admin,
      )
    ).ok,
  );
  assert.ok(
    !(
      await fetch(API_BASE + deskPath + '/operations', {
        headers: { Cookie: doctor.cookie },
      })
    ).ok,
  );
});

test('M7: lost acknowledgement, manual retry, private responses and redacted correlation IDs', async () => {
  const patient = await login('patientOne');
  const marker = 'synthetic-client-marker';
  const request = {
    method: 'POST',
    headers: {
      Cookie: patient.cookie,
      'Content-Type': 'application/json',
      'X-CSRF-Token': patient.csrfToken,
      'Idempotency-Key': randomBytes(20).toString('hex'),
      'X-Request-Id': marker,
    },
    body: JSON.stringify({
      slotId: DEMO_IDS.slots.A_D1_1030,
      serviceId: DEMO_IDS.services.A_cardio,
    }),
  };
  const endpoint = API_BASE + '/me/bookings';
  const lost = await fetch(endpoint, request);
  assert.equal(lost.status, 201);
  await lost.body?.cancel();
  const retry = await fetch(endpoint, request);
  assert.equal(retry.status, 201);
  assert.equal((await retry.json()).ticketNumber, 'C-024');
  const db = new pg.Client({ connectionString: TEST_MIGRATION_URL });
  await db.connect();
  try {
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM appointments WHERE slot_id=$1',
          [DEMO_IDS.slots.A_D1_1030],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await db.end();
  }
  const denied = await fetch(API_BASE + '/sessions/current', {
    headers: { 'X-Request-Id': marker },
  });
  assert.equal(denied.status, 401);
  for (const response of [lost, retry, denied]) {
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  }
  assert.ok(!(await denied.text()).includes(marker));
});
