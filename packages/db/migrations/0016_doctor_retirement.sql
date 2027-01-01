-- Delete the eligible single-clinic login, not the historical clinician/visit identity.
-- Preserve records, invoices, patient links and clinical/audit evidence.
CREATE OR REPLACE FUNCTION public.remove_clinic_doctor(target_member uuid, expected_name text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = off AS $$
DECLARE
  actor uuid := public.app_user_id();
  site uuid := public.app_clinic_id();
  subject uuid;
  practitioner uuid;
  affiliation uuid;
BEGIN
  IF public.app_role_context() <> 'staff' OR actor IS NULL OR site IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.memberships m JOIN public.membership_roles r ON r.membership_id=m.id
   WHERE m.user_id=actor AND m.clinic_id=site AND m.status='active' AND r.role='clinic_admin'
   FOR SHARE OF m,r;
  IF NOT FOUND THEN RETURN false; END IF;

  -- Lock credentials before the user row, matching password login/reset.
  PERFORM c.user_id FROM public.credentials c
   JOIN public.memberships m ON m.user_id=c.user_id
   WHERE m.id=target_member AND m.clinic_id=site AND m.user_id<>actor
   FOR UPDATE OF c;

  SELECT u.id,p.id,a.id INTO subject,practitioner,affiliation
  FROM public.memberships m JOIN public.users u ON u.id=m.user_id
   JOIN public.practitioners p ON p.user_id=u.id
   JOIN public.affiliations a ON a.practitioner_id=p.id AND a.clinic_id=site
  WHERE m.id=target_member AND m.clinic_id=site AND u.id<>actor AND u.display_name=expected_name
  AND EXISTS(SELECT FROM public.membership_roles r WHERE r.membership_id=m.id AND r.role='doctor')
  FOR UPDATE OF m,u,p,a;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM public.memberships WHERE user_id=subject AND id<>target_member)
    OR EXISTS(SELECT FROM public.membership_roles WHERE membership_id=target_member AND role<>'doctor')
    OR EXISTS(SELECT FROM public.affiliations WHERE practitioner_id=practitioner AND id<>affiliation)
    OR EXISTS(SELECT FROM public.patient_links WHERE user_id=subject OR verified_by=subject)
    OR EXISTS(SELECT FROM public.platform_operators WHERE user_id=subject)
    OR EXISTS(SELECT FROM public.care_family WHERE owner_id=subject)
    OR EXISTS(SELECT FROM public.care_reminder_preferences WHERE user_id=subject)
    OR EXISTS(SELECT FROM public.care_reminder_log WHERE user_id=subject)
    OR EXISTS(SELECT FROM public.appointments WHERE booked_by_user_id=subject)
    OR EXISTS(SELECT FROM public.activation_invites WHERE issuer=subject)
    OR EXISTS(SELECT FROM public.visit_passes WHERE issued_by=subject)
    OR EXISTS(SELECT FROM public.arrivals WHERE checked_by=subject)
    OR EXISTS(SELECT FROM public.care_invoices WHERE received_by=subject)
  THEN RETURN false; END IF;

  -- Coordinate with booking (shift locks) and surgery/shift creation (resource locks).
  PERFORM 1 FROM public.shifts WHERE affiliation_id=affiliation ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.resources WHERE kind='practitioner' AND owner_ref=practitioner FOR UPDATE;
  IF EXISTS(SELECT FROM public.live_claims WHERE practitioner_id=practitioner)
    OR EXISTS(SELECT FROM public.shifts WHERE affiliation_id=affiliation AND NOT closed AND ends_at>clock_timestamp())
    OR EXISTS(SELECT FROM public.appointments ap JOIN public.shifts s ON s.id=ap.shift_id
      WHERE s.affiliation_id=affiliation AND ap.status IN ('confirmed','waiting','called','consulting'))
    OR EXISTS(SELECT FROM public.care_surgeries cs JOIN public.appointments ap ON ap.id=cs.appointment_id
      JOIN public.shifts s ON s.id=ap.shift_id WHERE s.affiliation_id=affiliation
      AND cs.canceled_at IS NULL AND cs.ends_at>clock_timestamp())
    OR EXISTS(SELECT FROM public.reservations r JOIN public.resources res ON res.id=r.resource_id
      WHERE res.kind='practitioner' AND res.owner_ref=practitioner AND r.active AND r.end_at>clock_timestamp())
  THEN RETURN false; END IF;

  UPDATE public.affiliations SET published=false,duty='off' WHERE id=affiliation;
  UPDATE public.services SET published=false WHERE affiliation_id=affiliation;
  UPDATE public.shifts SET closed=true WHERE affiliation_id=affiliation;
  UPDATE public.slots SET blocked=true WHERE shift_id IN (SELECT id FROM public.shifts WHERE affiliation_id=affiliation);
  UPDATE public.resources SET active=false WHERE kind='practitioner' AND owner_ref=practitioner;
  DELETE FROM public.care_profiles WHERE practitioner_id=practitioner;
  UPDATE public.practitioners SET user_id=NULL WHERE id=practitioner;
  DELETE FROM public.membership_roles WHERE membership_id=target_member AND role='doctor';
  DELETE FROM public.memberships WHERE id=target_member;
  DELETE FROM public.credentials WHERE user_id=subject;
  DELETE FROM public.sessions WHERE user_id=subject;
  DELETE FROM public.auth_challenges WHERE user_id=subject;
  DELETE FROM public.request_keys WHERE actor_user_id=subject;
  UPDATE public.audit_events SET archived_actor_id=subject,actor_user_id=NULL WHERE actor_user_id=subject;
  DELETE FROM public.users WHERE id=subject;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.remove_clinic_doctor(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_clinic_doctor(uuid,text) TO cliniflow_app;
