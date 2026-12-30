-- Migration 0003_booking_locks.sql
-- Allow scoped row-locking (SELECT ... FOR UPDATE) on shifts/slots during booking
-- transactions, and add SECURITY DEFINER occupancy count helpers that never leak
-- other patients' rows or identities.

CREATE POLICY shifts_booking_lock ON shifts
  FOR UPDATE TO cliniflow_app
  USING (app_role_context() = 'booking' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'booking' AND clinic_id = app_clinic_id());

CREATE POLICY slots_booking_lock ON slots
  FOR UPDATE TO cliniflow_app
  USING (app_role_context() = 'booking' AND clinic_id = app_clinic_id())
  WITH CHECK (app_role_context() = 'booking' AND clinic_id = app_clinic_id());

CREATE OR REPLACE FUNCTION fn_slot_is_occupied(
  p_clinic_id uuid,
  p_slot_id uuid
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM appointments ap
    WHERE ap.clinic_id = p_clinic_id
      AND ap.slot_id = p_slot_id
      AND ap.status NOT IN ('canceled', 'moved')
  );
$$;

REVOKE ALL ON FUNCTION fn_slot_is_occupied(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_slot_is_occupied(uuid, uuid) TO cliniflow_app;

CREATE OR REPLACE FUNCTION fn_shift_occupied_count(
  p_clinic_id uuid,
  p_shift_id uuid
) RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::int
  FROM appointments ap
  WHERE ap.clinic_id = p_clinic_id
    AND ap.shift_id = p_shift_id
    AND ap.status NOT IN ('canceled', 'moved');
$$;

REVOKE ALL ON FUNCTION fn_shift_occupied_count(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_shift_occupied_count(uuid, uuid) TO cliniflow_app;
