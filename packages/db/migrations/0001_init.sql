-- Migration 0001_init.sql
-- CliniFlow core relational schema with composite FKs, partial unique indexes,
-- and btree_gist exclusion constraints for cross-clinic resource occupancy.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- Identity & global catalog
CREATE TABLE users (
  id uuid PRIMARY KEY,
  verified_identifier text NOT NULL UNIQUE,
  display_name text NOT NULL,
  preferred_locale text NOT NULL DEFAULT 'ar' CHECK (preferred_locale IN ('ar','fr','en')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_digest text NOT NULL UNIQUE,
  csrf_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE platform_operators (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE specialties (
  code text PRIMARY KEY,
  label_ar text NOT NULL,
  label_fr text NOT NULL,
  label_en text NOT NULL
);

CREATE TABLE practitioners (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  display_name text NOT NULL,
  languages text[] NOT NULL DEFAULT ARRAY['ar','fr']
);

-- Clinics & tenant-scoped entities
CREATE TABLE clinics (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published','suspended')),
  time_zone text NOT NULL DEFAULT 'Africa/Algiers',
  wilaya text NOT NULL,
  commune text NOT NULL,
  address text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rooms (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  code text NOT NULL,
  label text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (clinic_id, code),
  UNIQUE (clinic_id, id)
);
CREATE INDEX idx_rooms_clinic_id ON rooms(clinic_id);

CREATE TABLE memberships (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, user_id),
  UNIQUE (clinic_id, id)
);
CREATE INDEX idx_memberships_user_id ON memberships(user_id);

CREATE TABLE membership_roles (
  clinic_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('clinic_admin','secretary','doctor','patient')),
  PRIMARY KEY (membership_id, role),
  FOREIGN KEY (clinic_id, membership_id) REFERENCES memberships(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_membership_roles_clinic ON membership_roles(clinic_id);

CREATE TABLE patients (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  local_number text NOT NULL,
  full_name text NOT NULL,
  phone text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clinic_id, local_number),
  UNIQUE (clinic_id, id)
);
CREATE INDEX idx_patients_clinic_id ON patients(clinic_id);

CREATE TABLE patient_links (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  scope text NOT NULL DEFAULT 'self' CHECK (scope IN ('self','delegated')),
  verified_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  FOREIGN KEY (clinic_id, patient_id) REFERENCES patients(clinic_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX idx_patient_links_one_active_self
  ON patient_links(clinic_id, patient_id)
  WHERE scope = 'self' AND revoked_at IS NULL;
CREATE INDEX idx_patient_links_user_id ON patient_links(user_id);

CREATE TABLE affiliations (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  practitioner_id uuid NOT NULL REFERENCES practitioners(id) ON DELETE RESTRICT,
  specialty_code text NOT NULL REFERENCES specialties(code) ON DELETE RESTRICT,
  published boolean NOT NULL DEFAULT false,
  appointment_modes text[] NOT NULL DEFAULT ARRAY['in_person'],
  ticket_prefix text NOT NULL DEFAULT 'C',
  UNIQUE (clinic_id, practitioner_id),
  UNIQUE (clinic_id, id)
);
CREATE INDEX idx_affiliations_practitioner_id ON affiliations(practitioner_id);
CREATE INDEX idx_affiliations_specialty ON affiliations(specialty_code);

CREATE TABLE services (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  affiliation_id uuid NOT NULL,
  code text NOT NULL,
  name_ar text NOT NULL,
  name_fr text NOT NULL,
  name_en text NOT NULL,
  duration_min integer NOT NULL CHECK (duration_min > 0),
  price_centimes integer NOT NULL CHECK (price_centimes >= 0),
  published boolean NOT NULL DEFAULT true,
  UNIQUE (clinic_id, code),
  UNIQUE (clinic_id, id),
  FOREIGN KEY (clinic_id, affiliation_id) REFERENCES affiliations(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_services_affiliation_id ON services(affiliation_id);

CREATE TABLE shifts (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  affiliation_id uuid NOT NULL,
  room_id uuid NOT NULL,
  local_date date NOT NULL,
  time_zone text NOT NULL DEFAULT 'Africa/Algiers',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  duration_min integer NOT NULL CHECK (duration_min > 0),
  cap integer NOT NULL CHECK (cap > 0),
  reserved_count integer NOT NULL DEFAULT 0,
  mode text NOT NULL DEFAULT 'timed_slot' CHECK (mode IN ('timed_slot','numbered_shift','hybrid')),
  version integer NOT NULL DEFAULT 1,
  CHECK (ends_at > starts_at),
  CHECK (reserved_count >= 0 AND reserved_count <= cap),
  UNIQUE (clinic_id, id),
  FOREIGN KEY (clinic_id, affiliation_id) REFERENCES affiliations(clinic_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (clinic_id, room_id) REFERENCES rooms(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_shifts_affiliation_date ON shifts(affiliation_id, local_date);

CREATE TABLE shift_breaks (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at),
  FOREIGN KEY (clinic_id, shift_id) REFERENCES shifts(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_shift_breaks_shift_id ON shift_breaks(shift_id);

CREATE TABLE slots (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  shift_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  channel text NOT NULL DEFAULT 'public' CHECK (channel IN ('public','reserved_walk_in')),
  blocked boolean NOT NULL DEFAULT false,
  CHECK (ends_at > starts_at),
  UNIQUE (shift_id, starts_at),
  UNIQUE (clinic_id, id),
  FOREIGN KEY (clinic_id, shift_id) REFERENCES shifts(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_slots_clinic_starts ON slots(clinic_id, starts_at);

CREATE TABLE daily_counters (
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  local_date date NOT NULL,
  prefix text NOT NULL,
  last_value integer NOT NULL DEFAULT 0,
  PRIMARY KEY (clinic_id, local_date, prefix)
);

CREATE TABLE appointments (
  id uuid PRIMARY KEY,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  patient_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  service_id uuid NOT NULL,
  source text NOT NULL DEFAULT 'online' CHECK (source IN ('online','phone','walk_in')),
  status text NOT NULL DEFAULT 'confirmed' CHECK (
    status IN ('confirmed','waiting','called','consulting','completed','canceled','no_show','moved')
  ),
  booked_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  arrived_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  fee_centimes_snapshot integer NOT NULL CHECK (fee_centimes_snapshot >= 0),
  ticket_number text NOT NULL,
  cancel_reason text,
  canceled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (clinic_id, id),
  FOREIGN KEY (clinic_id, patient_id) REFERENCES patients(clinic_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (clinic_id, shift_id) REFERENCES shifts(clinic_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (clinic_id, slot_id) REFERENCES slots(clinic_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (clinic_id, service_id) REFERENCES services(clinic_id, id) ON DELETE RESTRICT
);
CREATE INDEX idx_appointments_clinic_status ON appointments(clinic_id, status);
CREATE INDEX idx_appointments_patient_id ON appointments(patient_id);
CREATE INDEX idx_appointments_shift_id ON appointments(shift_id);

-- Partial unique index: at most one non-released visit per slot
CREATE UNIQUE INDEX idx_appointments_active_slot
  ON appointments(clinic_id, slot_id)
  WHERE status NOT IN ('canceled','moved');

-- Partial unique index: disallow duplicate non-released patient/shift in MVP
CREATE UNIQUE INDEX idx_appointments_active_patient_shift
  ON appointments(clinic_id, patient_id, shift_id)
  WHERE status NOT IN ('canceled','moved');

-- Global opaque resource registry and conflict-free reservations
CREATE TABLE resources (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('practitioner','room','equipment')),
  owner_ref uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (kind, owner_ref)
);

CREATE TABLE reservations (
  id uuid PRIMARY KEY,
  resource_id uuid NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  clinic_id uuid NOT NULL REFERENCES clinics(id) ON DELETE RESTRICT,
  appointment_id uuid,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  kind text NOT NULL DEFAULT 'appointment' CHECK (kind IN ('appointment','surgery_block','exception')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  FOREIGN KEY (clinic_id, appointment_id) REFERENCES appointments(clinic_id, id) ON DELETE RESTRICT,
  CONSTRAINT ex_reservations_no_overlap
    EXCLUDE USING gist (
      resource_id WITH =,
      tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (active = true)
);
CREATE INDEX idx_reservations_appointment_id ON reservations(appointment_id);
CREATE INDEX idx_reservations_resource_range ON reservations(resource_id, start_at, end_at) WHERE active = true;

-- Audit, outbox, and idempotency keys
CREATE TABLE audit_events (
  id uuid PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  clinic_id uuid REFERENCES clinics(id) ON DELETE RESTRICT,
  object_type text NOT NULL,
  object_id text NOT NULL,
  action text NOT NULL,
  reason_code text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_clinic_time ON audit_events(clinic_id, occurred_at DESC);

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY,
  clinic_id uuid REFERENCES clinics(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  event_version integer NOT NULL DEFAULT 1,
  payload jsonb NOT NULL,
  delivery_state text NOT NULL DEFAULT 'pending' CHECK (delivery_state IN ('pending','published','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX idx_outbox_pending ON outbox_events(delivery_state, created_at);

CREATE TABLE request_keys (
  id uuid PRIMARY KEY,
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  route text NOT NULL,
  idem_key text NOT NULL,
  payload_digest text NOT NULL,
  response_status integer NOT NULL,
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (actor_user_id, route, idem_key)
);
