-- Migration 0002_rls.sql
-- Non-owner application role with NOBYPASSRLS, deny-by-default row policies,
-- and SECURITY DEFINER functions for strictly scoped cross-tenant operations.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cliniflow_app') THEN
    CREATE ROLE cliniflow_app LOGIN PASSWORD 'cliniflow_local_app' NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO cliniflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO cliniflow_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cliniflow_app;

-- Helper functions reading transaction-local GUCs (reset automatically on COMMIT/ROLLBACK)
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_clinic_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.clinic_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_role_context() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.role_context', true), ''), 'none');
$$;

-- Enable & FORCE RLS on tenant-private tables
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_links FORCE ROW LEVEL SECURITY;

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms FORCE ROW LEVEL SECURITY;

ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE services FORCE ROW LEVEL SECURITY;

ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts FORCE ROW LEVEL SECURITY;

ALTER TABLE shift_breaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_breaks FORCE ROW LEVEL SECURITY;

ALTER TABLE slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE slots FORCE ROW LEVEL SECURITY;

ALTER TABLE daily_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_counters FORCE ROW LEVEL SECURITY;

ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;

ALTER TABLE outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_events FORCE ROW LEVEL SECURITY;

ALTER TABLE request_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_keys FORCE ROW LEVEL SECURITY;

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_roles FORCE ROW LEVEL SECURITY;

-- Policies: DENY BY DEFAULT (no matching policy = 0 rows / error)

-- Patients: strictly staff of active clinic OR linked self patient read
CREATE POLICY patients_staff_all ON patients
  FOR ALL TO cliniflow_app
  USING (
    app_role_context() = 'staff'
    AND clinic_id = app_clinic_id()
    AND EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.clinic_id = patients.clinic_id
        AND m.user_id = app_user_id()
        AND m.status = 'active'
    )
  )
  WITH CHECK (
    app_role_context() = 'staff'
    AND clinic_id = app_clinic_id()
  );

CREATE POLICY patients_self_select ON patients
  FOR SELECT TO cliniflow_app
  USING (
    app_role_context() = 'patient'
    AND EXISTS (
      SELECT 1 FROM patient_links pl
      WHERE pl.clinic_id = patients.clinic_id
        AND pl.patient_id = patients.id
        AND pl.user_id = app_user_id()
        AND pl.revoked_at IS NULL
    )
  );

CREATE POLICY patients_self_insert ON patients
  FOR INSERT TO cliniflow_app
  WITH CHECK (
    app_role_context() = 'booking'
    AND clinic_id = app_clinic_id()
  );

-- Patient links
CREATE POLICY patient_links_staff_all ON patient_links
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

CREATE POLICY patient_links_self_select ON patient_links
  FOR SELECT TO cliniflow_app
  USING (
    app_role_context() IN ('patient', 'booking')
    AND user_id = app_user_id()
  );

CREATE POLICY patient_links_booking_insert ON patient_links
  FOR INSERT TO cliniflow_app
  WITH CHECK (
    app_role_context() = 'booking'
    AND clinic_id = app_clinic_id()
    AND user_id = app_user_id()
  );

-- Memberships & roles
CREATE POLICY memberships_self_or_staff ON memberships
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'auth')
    OR (user_id = app_user_id())
    OR (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  );

CREATE POLICY membership_roles_self_or_staff ON membership_roles
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'auth')
    OR (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
    OR EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.id = membership_roles.membership_id
        AND m.user_id = app_user_id()
    )
  );

-- Rooms: staff in clinic, or public/booking read
CREATE POLICY rooms_read ON rooms
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
    OR app_role_context() IN ('public', 'patient', 'booking')
  );

CREATE POLICY rooms_staff_write ON rooms
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

-- Services
CREATE POLICY services_read ON services
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
    OR (app_role_context() IN ('public', 'patient', 'booking') AND published = true)
  );

-- Shifts
CREATE POLICY shifts_staff_all ON shifts
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

CREATE POLICY shifts_read_booking ON shifts
  FOR SELECT TO cliniflow_app
  USING (app_role_context() IN ('public', 'patient', 'booking'));

CREATE POLICY shift_breaks_read ON shift_breaks
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
    OR app_role_context() IN ('public', 'patient', 'booking')
  );

CREATE POLICY shift_breaks_staff_write ON shift_breaks
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

-- Slots
CREATE POLICY slots_staff_all ON slots
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

CREATE POLICY slots_public_read ON slots
  FOR SELECT TO cliniflow_app
  USING (
    app_role_context() IN ('public', 'patient', 'booking')
    AND channel = 'public'
    AND blocked = false
  );

-- Daily counters
CREATE POLICY daily_counters_scoped ON daily_counters
  FOR ALL TO cliniflow_app
  USING (app_role_context() IN ('staff', 'booking') AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() IN ('staff', 'booking') AND clinic_id = app_clinic_id());

-- Appointments: staff of clinic OR linked patient (read & cancel) OR booking tx
CREATE POLICY appointments_staff_all ON appointments
  FOR ALL TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

CREATE POLICY appointments_patient_select ON appointments
  FOR SELECT TO cliniflow_app
  USING (
    app_role_context() IN ('patient', 'booking')
    AND EXISTS (
      SELECT 1 FROM patient_links pl
      WHERE pl.clinic_id = appointments.clinic_id
        AND pl.patient_id = appointments.patient_id
        AND pl.user_id = app_user_id()
        AND pl.revoked_at IS NULL
    )
  );

CREATE POLICY appointments_patient_update ON appointments
  FOR UPDATE TO cliniflow_app
  USING (
    app_role_context() = 'patient'
    AND EXISTS (
      SELECT 1 FROM patient_links pl
      WHERE pl.clinic_id = appointments.clinic_id
        AND pl.patient_id = appointments.patient_id
        AND pl.user_id = app_user_id()
        AND pl.revoked_at IS NULL
    )
  )
  WITH CHECK (app_role_context() = 'patient');

CREATE POLICY appointments_booking_insert ON appointments
  FOR INSERT TO cliniflow_app
  WITH CHECK (
    app_role_context() = 'booking'
    AND clinic_id = app_clinic_id()
    AND booked_by_user_id = app_user_id()
  );

-- Reservations: tenant scoped on SELECT/UPDATE, booking inserts for its clinic
CREATE POLICY reservations_scoped ON reservations
  FOR ALL TO cliniflow_app
  USING (
    app_role_context() IN ('staff', 'booking', 'patient')
    AND clinic_id = app_clinic_id()
  )
  WITH CHECK (
    app_role_context() IN ('staff', 'booking')
    AND clinic_id = app_clinic_id()
  );

-- Audit & Outbox
CREATE POLICY audit_insert ON audit_events
  FOR INSERT TO cliniflow_app
  WITH CHECK (
    app_role_context() IN ('staff', 'booking', 'patient', 'auth', 'operator')
  );

CREATE POLICY audit_staff_select ON audit_events
  FOR SELECT TO cliniflow_app
  USING (
    (app_role_context() = 'staff' AND clinic_id = app_clinic_id())
    OR (app_role_context() = 'operator')
  );

CREATE POLICY outbox_insert ON outbox_events
  FOR INSERT TO cliniflow_app
  WITH CHECK (
    app_role_context() IN ('staff', 'booking', 'patient')
  );

CREATE POLICY outbox_staff_select ON outbox_events
  FOR SELECT TO cliniflow_app
  USING (app_role_context() = 'staff' AND clinic_id = app_clinic_id());

-- Request keys (idempotency): strictly scoped to acting user
CREATE POLICY request_keys_actor_all ON request_keys
  FOR ALL TO cliniflow_app
  USING (actor_user_id = app_user_id())
  WITH CHECK (actor_user_id = app_user_id());

-- SECURITY DEFINER private cross-clinic scheduling check:
-- Returns ONLY boolean (conflict / no conflict) without exposing any clinic, patient or slot detail.
CREATE OR REPLACE FUNCTION fn_has_resource_conflict(
  p_resource_id uuid,
  p_start timestamptz,
  p_end timestamptz
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM reservations r
    WHERE r.resource_id = p_resource_id
      AND r.active = true
      AND tstzrange(r.start_at, r.end_at, '[)') && tstzrange(p_start, p_end, '[)')
  );
$$;

REVOKE ALL ON FUNCTION fn_has_resource_conflict(uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_has_resource_conflict(uuid, timestamptz, timestamptz) TO cliniflow_app;

-- SECURITY DEFINER helper: public available slot check (returns slotIds occupied across clinics
-- ONLY as a boolean for a given slot, never disclosing the other clinic's identity).
CREATE OR REPLACE FUNCTION fn_is_slot_bookable(
  p_slot_id uuid,
  p_now timestamptz
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM slots s
    JOIN shifts sh ON sh.id = s.shift_id AND sh.clinic_id = s.clinic_id
    JOIN affiliations a ON a.id = sh.affiliation_id AND a.clinic_id = s.clinic_id
    JOIN clinics c ON c.id = s.clinic_id
    JOIN resources rp ON rp.kind = 'practitioner' AND rp.owner_ref = a.practitioner_id
    WHERE s.id = p_slot_id
      AND s.channel = 'public'
      AND s.blocked = false
      AND s.starts_at > p_now
      AND a.published = true
      AND c.publication_status = 'published'
      AND NOT EXISTS (
        SELECT 1 FROM appointments ap
        WHERE ap.clinic_id = s.clinic_id
          AND ap.slot_id = s.id
          AND ap.status NOT IN ('canceled', 'moved')
      )
      AND (
        SELECT count(*)::int FROM appointments ap2
        WHERE ap2.clinic_id = s.clinic_id
          AND ap2.shift_id = s.shift_id
          AND ap2.status NOT IN ('canceled', 'moved')
      ) < sh.cap
      AND NOT EXISTS (
        SELECT 1 FROM reservations r
        WHERE r.resource_id = rp.id
          AND r.active = true
          AND tstzrange(r.start_at, r.end_at, '[)') && tstzrange(s.starts_at, s.ends_at, '[)')
      )
  );
$$;

REVOKE ALL ON FUNCTION fn_is_slot_bookable(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_is_slot_bookable(uuid, timestamptz) TO cliniflow_app;
