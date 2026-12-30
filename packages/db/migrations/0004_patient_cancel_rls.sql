-- Migration 0004_patient_cancel_rls.sql
-- Allow a patient to release (set active = false) ONLY the reservations attached
-- to their own verified linked appointment during cancellation.

CREATE POLICY reservations_patient_release ON reservations
  FOR UPDATE TO cliniflow_app
  USING (
    app_role_context() = 'patient'
    AND clinic_id = app_clinic_id()
    AND appointment_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM appointments ap
      JOIN patient_links pl
        ON pl.clinic_id = ap.clinic_id
       AND pl.patient_id = ap.patient_id
      WHERE ap.clinic_id = reservations.clinic_id
        AND ap.id = reservations.appointment_id
        AND pl.user_id = app_user_id()
        AND pl.revoked_at IS NULL
    )
  )
  WITH CHECK (
    app_role_context() = 'patient'
    AND clinic_id = app_clinic_id()
    AND active = false
  );
