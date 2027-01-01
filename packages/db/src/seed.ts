import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DEMO_IDS } from './demo-ids.js';
import { hashPassword } from './password.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function getVisitDay(): string {
  const mode = process.env.SEED_MODE ?? 'fixture';
  if (mode === 'relative') {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return tomorrow.toISOString().slice(0, 10);
  }
  // Exact date from demo.json
  return '2027-01-05';
}

function algiersIso(day: string, hhmm: string): string {
  // Africa/Algiers is UTC+01:00 with no DST
  return `${day}T${hhmm}:00+01:00`;
}

export async function runSeed(connectionString?: string): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run synthetic demo seed in production.');
  }

  const url = connectionString ?? process.env.DATABASE_MIGRATION_URL;
  if (!url) {
    throw new Error('DATABASE_MIGRATION_URL is required to run seed.');
  }

  const demoPassword = process.env.DEMO_USER_PASSWORD;
  if (!demoPassword || demoPassword.length < 6) {
    throw new Error(
      'DEMO_USER_PASSWORD (min 6 chars) must be set in environment or .env for local demo seed.',
    );
  }

  const passwordHash = hashPassword(demoPassword);
  const visitDay = getVisitDay();

  const client = new pg.Client({ connectionString: url });
  await client.connect();

  try {
    await client.query('BEGIN');

    // Specialties
    await client.query(
      `INSERT INTO specialties (code, label_ar, label_fr, label_en)
       VALUES
         ('cardiology', 'أمراض القلب', 'Cardiologie', 'Cardiology'),
         ('dentistry', 'طب الأسنان', 'Dentisterie', 'Dentistry')
       ON CONFLICT (code) DO UPDATE SET
         label_ar = EXCLUDED.label_ar,
         label_fr = EXCLUDED.label_fr,
         label_en = EXCLUDED.label_en`,
    );

    // Users (synthetic only)
    const users = [
      { id: DEMO_IDS.users.adminA, ident: 'adminA', name: 'Nabil Mansouri', locale: 'fr' },
      { id: DEMO_IDS.users.adminB, ident: 'adminB', name: 'Salima Boudiaf', locale: 'fr' },
      { id: DEMO_IDS.users.receptionA, ident: 'receptionA', name: 'Imane Haddad', locale: 'ar' },
      { id: DEMO_IDS.users.doctorD1, ident: 'doctorD1', name: 'Dr Amine Bensalem', locale: 'fr' },
      { id: DEMO_IDS.users.doctorD2, ident: 'doctorD2', name: 'Dr Yasmine Belkacem', locale: 'ar' },
      { id: DEMO_IDS.users.patientOne, ident: 'patientOne', name: 'Mehdi Benyoucef', locale: 'ar' },
      { id: DEMO_IDS.users.patientTwo, ident: 'patientTwo', name: 'Lina Aït Saïd', locale: 'fr' },
      { id: DEMO_IDS.users.operator, ident: 'operator', name: 'Riad Amrani', locale: 'en' },
      { id: DEMO_IDS.users.synthOne, ident: 'synthOne', name: 'Karim Bouziane', locale: 'ar' },
      { id: DEMO_IDS.users.synthTwo, ident: 'synthTwo', name: 'Nadia Cherif', locale: 'ar' },
    ];

    for (const u of users) {
      await client.query(
        `INSERT INTO users (id, verified_identifier, display_name, preferred_locale, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.ident, u.name, u.locale],
      );
      await client.query(
        `INSERT INTO credentials (user_id, password_hash)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [u.id, passwordHash],
      );
    }

    // Platform operator (separate from clinic memberships, no clinical grant)
    await client.query(
      `INSERT INTO platform_operators (user_id, active)
       VALUES ($1, true)
       ON CONFLICT (user_id) DO NOTHING`,
      [DEMO_IDS.users.operator],
    );

    // Clinics from demo.json
    await client.query(
      `INSERT INTO clinics (id, slug, name, publication_status, time_zone, wilaya, commune, address)
       VALUES
         ($1, 'clinique-demo-atlas', 'Clinique Atlas Santé', 'published', 'Africa/Algiers', 'Tissemsilt', 'Tissemsilt', 'Rue de démonstration 12, Tissemsilt'),
         ($2, 'clinique-demo-horizon', 'Clinique El Bahia', 'published', 'Africa/Algiers', 'Oran', 'Oran', 'Boulevard de démonstration 44, Oran')
       ON CONFLICT (id) DO UPDATE SET
         publication_status = EXCLUDED.publication_status`,
      [DEMO_IDS.clinics.A, DEMO_IDS.clinics.B],
    );

    // Rooms
    await client.query(
      `INSERT INTO rooms (id, clinic_id, code, label, active)
       VALUES
         ($1, $4, '04', 'Room 04 - Cardiology', true),
         ($2, $4, '05', 'Room 05 - Dentistry', true),
         ($3, $5, '02', 'Room 02 - Cardiology', true)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.rooms.A_04,
        DEMO_IDS.rooms.A_05,
        DEMO_IDS.rooms.B_02,
        DEMO_IDS.clinics.A,
        DEMO_IDS.clinics.B,
      ],
    );

    // Memberships & roles
    const memberships = [
      { id: DEMO_IDS.memberships.adminA, clinic: DEMO_IDS.clinics.A, user: DEMO_IDS.users.adminA, role: 'clinic_admin' },
      { id: DEMO_IDS.memberships.adminB, clinic: DEMO_IDS.clinics.B, user: DEMO_IDS.users.adminB, role: 'clinic_admin' },
      { id: DEMO_IDS.memberships.receptionA, clinic: DEMO_IDS.clinics.A, user: DEMO_IDS.users.receptionA, role: 'secretary' },
      { id: DEMO_IDS.memberships.doctorD1_A, clinic: DEMO_IDS.clinics.A, user: DEMO_IDS.users.doctorD1, role: 'doctor' },
      { id: DEMO_IDS.memberships.doctorD1_B, clinic: DEMO_IDS.clinics.B, user: DEMO_IDS.users.doctorD1, role: 'doctor' },
      { id: DEMO_IDS.memberships.doctorD2_A, clinic: DEMO_IDS.clinics.A, user: DEMO_IDS.users.doctorD2, role: 'doctor' },
    ];
    for (const m of memberships) {
      await client.query(
        `INSERT INTO memberships (id, clinic_id, user_id, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (clinic_id, user_id) DO NOTHING`,
        [m.id, m.clinic, m.user],
      );
      await client.query(
        `INSERT INTO membership_roles (clinic_id, membership_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (membership_id, role) DO NOTHING`,
        [m.clinic, m.id, m.role],
      );
    }

    // Practitioners
    await client.query(
      `INSERT INTO practitioners (id, user_id, display_name, languages)
       VALUES
         ($1, $3, 'Dr Amine Bensalem', ARRAY['ar','fr']),
         ($2, $4, 'Dr Yasmine Belkacem', ARRAY['ar','fr','en'])
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.practitioners.D1,
        DEMO_IDS.practitioners.D2,
        DEMO_IDS.users.doctorD1,
        DEMO_IDS.users.doctorD2,
      ],
    );

    // Affiliations (D1 works in both A & B; D2 works in A)
    await client.query(
      `INSERT INTO affiliations (id, clinic_id, practitioner_id, specialty_code, published, appointment_modes, ticket_prefix)
       VALUES
         ($1, $4, $6, 'cardiology', true, ARRAY['in_person','follow_up'], 'C'),
         ($2, $5, $6, 'cardiology', true, ARRAY['in_person'], 'H'),
         ($3, $4, $7, 'dentistry', true, ARRAY['in_person'], 'D')
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.affiliations.A_D1,
        DEMO_IDS.affiliations.B_D1,
        DEMO_IDS.affiliations.A_D2,
        DEMO_IDS.clinics.A,
        DEMO_IDS.clinics.B,
        DEMO_IDS.practitioners.D1,
        DEMO_IDS.practitioners.D2,
      ],
    );

    // Services (Cardio fee = 250000 centimes = 2,500 DZD from demo.json)
    await client.query(
      `INSERT INTO services (id, clinic_id, affiliation_id, code, name_ar, name_fr, name_en, duration_min, price_centimes, published)
       VALUES
         ($1, $4, $6, 'svc-cardio', 'استشارة أمراض القلب', 'Consultation cardiologie', 'Cardiology consultation', 30, 250000, true),
         ($2, $5, $7, 'svc-cardio-b', 'استشارة أمراض القلب', 'Consultation cardiologie', 'Cardiology consultation', 30, 300000, true),
         ($3, $4, $8, 'svc-dental', 'فحص طب الأسنان', 'Consultation dentaire', 'Dental consultation', 30, 200000, true)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.services.A_cardio,
        DEMO_IDS.services.B_cardio,
        DEMO_IDS.services.A_dental,
        DEMO_IDS.clinics.A,
        DEMO_IDS.clinics.B,
        DEMO_IDS.affiliations.A_D1,
        DEMO_IDS.affiliations.B_D1,
        DEMO_IDS.affiliations.A_D2,
      ],
    );

    // Global opaque resources for conflict prevention
    await client.query(
      `INSERT INTO resources (id, kind, owner_ref, active)
       VALUES
         ($1, 'practitioner', $6, true),
         ($2, 'practitioner', $7, true),
         ($3, 'room', $8, true),
         ($4, 'room', $9, true),
         ($5, 'room', $10, true)
       ON CONFLICT (kind, owner_ref) DO NOTHING`,
      [
        DEMO_IDS.resources.practitioner_D1,
        DEMO_IDS.resources.practitioner_D2,
        DEMO_IDS.resources.room_A_04,
        DEMO_IDS.resources.room_A_05,
        DEMO_IDS.resources.room_B_02,
        DEMO_IDS.practitioners.D1,
        DEMO_IDS.practitioners.D2,
        DEMO_IDS.rooms.A_04,
        DEMO_IDS.rooms.A_05,
        DEMO_IDS.rooms.B_02,
      ],
    );

    // Synthetic local patients
    await client.query(
      `INSERT INTO patients (id, clinic_id, local_number, full_name, phone)
       VALUES
         ($1, $6, 'ATL-001', 'Karim Bouziane', NULL),
         ($2, $6, 'ATL-002', 'Nadia Cherif', NULL),
         ($3, $6, 'ATL-003', 'Mehdi Benyoucef', NULL),
         ($4, $6, 'ATL-004', 'Lina Aït Saïd', NULL),
         ($5, $7, 'HOR-001', 'Samira Khelifi', NULL)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.patients.A_synth1,
        DEMO_IDS.patients.A_synth2,
        DEMO_IDS.patients.A_patientOne,
        DEMO_IDS.patients.A_patientTwo,
        DEMO_IDS.patients.B_privatePatient,
        DEMO_IDS.clinics.A,
        DEMO_IDS.clinics.B,
      ],
    );

    // Self patient links for patientOne and patientTwo at Clinic A
    await client.query(
      `INSERT INTO patient_links (id, clinic_id, patient_id, user_id, scope)
       VALUES
         ($1, $3, $4, $6, 'self'),
         ($2, $3, $5, $7, 'self')
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.patientLinks.A_patientOne,
        DEMO_IDS.patientLinks.A_patientTwo,
        DEMO_IDS.clinics.A,
        DEMO_IDS.patients.A_patientOne,
        DEMO_IDS.patients.A_patientTwo,
        DEMO_IDS.users.patientOne,
        DEMO_IDS.users.patientTwo,
      ],
    );

    // Shifts
    await client.query(
      `INSERT INTO shifts (id, clinic_id, affiliation_id, room_id, local_date, time_zone, starts_at, ends_at, duration_min, cap, reserved_count, mode, version)
       VALUES
         ($1, $4, $6, $9, $12::date, 'Africa/Algiers', $13::timestamptz, $14::timestamptz, 30, 3, 0, 'timed_slot', 1),
         ($2, $5, $7, $10, $12::date, 'Africa/Algiers', $15::timestamptz, $16::timestamptz, 30, 4, 0, 'timed_slot', 1),
         ($3, $4, $8, $11, $12::date, 'Africa/Algiers', $13::timestamptz, $14::timestamptz, 30, 2, 0, 'timed_slot', 1)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.shifts.A_D1_morning,
        DEMO_IDS.shifts.B_D1_afternoon,
        DEMO_IDS.shifts.A_D2_morning,
        DEMO_IDS.clinics.A,
        DEMO_IDS.clinics.B,
        DEMO_IDS.affiliations.A_D1,
        DEMO_IDS.affiliations.B_D1,
        DEMO_IDS.affiliations.A_D2,
        DEMO_IDS.rooms.A_04,
        DEMO_IDS.rooms.B_02,
        DEMO_IDS.rooms.A_05,
        visitDay,
        algiersIso(visitDay, '09:00'),
        algiersIso(visitDay, '11:00'),
        algiersIso(visitDay, '14:00'),
        algiersIso(visitDay, '16:00'),
      ],
    );

    // Break 10:00–10:30 for Clinic A / D1
    await client.query(
      `INSERT INTO shift_breaks (id, clinic_id, shift_id, starts_at, ends_at)
       VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [
        DEMO_IDS.shiftBreaks.A_D1_1000,
        DEMO_IDS.clinics.A,
        DEMO_IDS.shifts.A_D1_morning,
        algiersIso(visitDay, '10:00'),
        algiersIso(visitDay, '10:30'),
      ],
    );

    // Slots (note: NO 10:00-10:30 break slot!)
    const slots = [
      { id: DEMO_IDS.slots.A_D1_0900, clinic: DEMO_IDS.clinics.A, shift: DEMO_IDS.shifts.A_D1_morning, s: '09:00', e: '09:30' },
      { id: DEMO_IDS.slots.A_D1_0930, clinic: DEMO_IDS.clinics.A, shift: DEMO_IDS.shifts.A_D1_morning, s: '09:30', e: '10:00' },
      { id: DEMO_IDS.slots.A_D1_1030, clinic: DEMO_IDS.clinics.A, shift: DEMO_IDS.shifts.A_D1_morning, s: '10:30', e: '11:00' },
      { id: DEMO_IDS.slots.B_D1_1400, clinic: DEMO_IDS.clinics.B, shift: DEMO_IDS.shifts.B_D1_afternoon, s: '14:00', e: '14:30' },
      { id: DEMO_IDS.slots.B_D1_1430, clinic: DEMO_IDS.clinics.B, shift: DEMO_IDS.shifts.B_D1_afternoon, s: '14:30', e: '15:00' },
      { id: DEMO_IDS.slots.B_D1_1500, clinic: DEMO_IDS.clinics.B, shift: DEMO_IDS.shifts.B_D1_afternoon, s: '15:00', e: '15:30' },
      { id: DEMO_IDS.slots.B_D1_1530, clinic: DEMO_IDS.clinics.B, shift: DEMO_IDS.shifts.B_D1_afternoon, s: '15:30', e: '16:00' },
      { id: DEMO_IDS.slots.A_D2_0900, clinic: DEMO_IDS.clinics.A, shift: DEMO_IDS.shifts.A_D2_morning, s: '09:00', e: '09:30' },
      { id: DEMO_IDS.slots.A_D2_0930, clinic: DEMO_IDS.clinics.A, shift: DEMO_IDS.shifts.A_D2_morning, s: '09:30', e: '10:00' },
    ];
    for (const sl of slots) {
      await client.query(
        `INSERT INTO slots (id, clinic_id, shift_id, starts_at, ends_at, channel, blocked)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, 'public', false)
         ON CONFLICT (id) DO NOTHING`,
        [sl.id, sl.clinic, sl.shift, algiersIso(visitDay, sl.s), algiersIso(visitDay, sl.e)],
      );
    }

    // Daily counter initialized so next ticket for Clinic A cardio is C-024 (per demo.json nextCounter: 24)
    await client.query(
      `INSERT INTO daily_counters (clinic_id, local_date, prefix, last_value)
       VALUES ($1, $2::date, 'C', 23)
       ON CONFLICT (clinic_id, local_date, prefix) DO NOTHING`,
      [DEMO_IDS.clinics.A, visitDay],
    );

    // Pre-occupied 09:00 and 09:30 visits for unrelated synthetic people
    const existingAppts = [
      {
        id: DEMO_IDS.appointments.A_D1_0900_synth1,
        patient: DEMO_IDS.patients.A_synth1,
        slot: DEMO_IDS.slots.A_D1_0900,
        bookedBy: DEMO_IDS.users.synthOne,
        s: '09:00',
        e: '09:30',
        ticket: 'C-022',
        resPrac: DEMO_IDS.reservations.A_D1_0900_prac,
        resRoom: DEMO_IDS.reservations.A_D1_0900_room,
      },
      {
        id: DEMO_IDS.appointments.A_D1_0930_synth2,
        patient: DEMO_IDS.patients.A_synth2,
        slot: DEMO_IDS.slots.A_D1_0930,
        bookedBy: DEMO_IDS.users.synthTwo,
        s: '09:30',
        e: '10:00',
        ticket: 'C-023',
        resPrac: DEMO_IDS.reservations.A_D1_0930_prac,
        resRoom: DEMO_IDS.reservations.A_D1_0930_room,
      },
    ];

    for (const ap of existingAppts) {
      await client.query(
        `INSERT INTO appointments (
           id, clinic_id, patient_id, shift_id, slot_id, service_id,
           source, status, booked_by_user_id, starts_at, ends_at,
           revision, fee_centimes_snapshot, ticket_number
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           'online', 'confirmed', $7, $8::timestamptz, $9::timestamptz,
           1, 250000, $10
         )
         ON CONFLICT (id) DO NOTHING`,
        [
          ap.id,
          DEMO_IDS.clinics.A,
          ap.patient,
          DEMO_IDS.shifts.A_D1_morning,
          ap.slot,
          DEMO_IDS.services.A_cardio,
          ap.bookedBy,
          algiersIso(visitDay, ap.s),
          algiersIso(visitDay, ap.e),
          ap.ticket,
        ],
      );

      await client.query(
        `INSERT INTO reservations (id, resource_id, clinic_id, appointment_id, start_at, end_at, kind, active)
         VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, 'appointment', true)
         ON CONFLICT (id) DO NOTHING`,
        [
          ap.resPrac,
          DEMO_IDS.resources.practitioner_D1,
          DEMO_IDS.clinics.A,
          ap.id,
          algiersIso(visitDay, ap.s),
          algiersIso(visitDay, ap.e),
        ],
      );
      await client.query(
        `INSERT INTO reservations (id, resource_id, clinic_id, appointment_id, start_at, end_at, kind, active)
         VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, 'appointment', true)
         ON CONFLICT (id) DO NOTHING`,
        [
          ap.resRoom,
          DEMO_IDS.resources.room_A_04,
          DEMO_IDS.clinics.A,
          ap.id,
          algiersIso(visitDay, ap.s),
          algiersIso(visitDay, ap.e),
        ],
      );
    }

    await client.query('COMMIT');
    console.log(`Seed complete (synthetic demo, visitDay=${visitDay}).`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  runSeed().catch((err: unknown) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
