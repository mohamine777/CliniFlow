-- Keep historical clinical references separate from a deleted login.
ALTER TABLE practitioners ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE audit_events ADD COLUMN archived_actor_id uuid;
CREATE FUNCTION public.remove_clinic_doctor(target_member uuid, expected_name text)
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
    OR EXISTS(SELECT FROM public.patient_links WHERE user_id=subject)
    OR EXISTS(SELECT FROM public.platform_operators WHERE user_id=subject)
    OR EXISTS(SELECT FROM public.live_claims WHERE practitioner_id=practitioner)
  THEN RETURN false; END IF;
  PERFORM 1 FROM public.shifts WHERE affiliation_id=affiliation ORDER BY id FOR UPDATE;
  IF EXISTS(SELECT FROM public.shifts WHERE affiliation_id=affiliation AND NOT closed AND ends_at>now())
    OR EXISTS(SELECT FROM public.appointments ap JOIN public.shifts s ON s.id=ap.shift_id
      WHERE s.affiliation_id=affiliation AND ap.status IN ('confirmed','waiting','called','consulting'))
  THEN RETURN false; END IF;

  UPDATE public.affiliations SET published=false,duty='off' WHERE id=affiliation;
  UPDATE public.services SET published=false WHERE affiliation_id=affiliation;
  UPDATE public.practitioners SET user_id=NULL WHERE id=practitioner;
  DELETE FROM public.membership_roles WHERE membership_id=target_member AND role='doctor';
  DELETE FROM public.memberships WHERE id=target_member;
  DELETE FROM public.credentials WHERE user_id=subject;
  DELETE FROM public.sessions WHERE user_id=subject;
  DELETE FROM public.request_keys WHERE actor_user_id=subject;
  UPDATE public.audit_events SET archived_actor_id=subject,actor_user_id=NULL WHERE actor_user_id=subject;
  DELETE FROM public.users WHERE id=subject;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.remove_clinic_doctor(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_clinic_doctor(uuid,text) TO cliniflow_app;
