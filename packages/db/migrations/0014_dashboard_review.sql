-- Separate patient-visible content from private clinician notes, even at the SQL boundary.
DROP POLICY care_record_read ON care_records;
CREATE POLICY care_record_read ON care_records FOR SELECT TO cliniflow_app USING(care_doctor(appointment_id));
ALTER TABLE care_records ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
CREATE FUNCTION public.care_my_records() RETURNS TABLE(appointment_id uuid, diagnosis text, prescription text, published_at timestamptz)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 SELECT cr.appointment_id,cr.diagnosis,cr.prescription,cr.published_at
 FROM public.care_records cr JOIN public.appointments a ON a.id=cr.appointment_id
 WHERE cr.published_at IS NOT NULL AND public.app_role_context()='patient'
 AND EXISTS(SELECT FROM public.patient_links l WHERE l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id AND l.scope='self' AND l.revoked_at IS NULL AND l.user_id=public.app_user_id());
$$;
REVOKE ALL ON FUNCTION public.care_my_records() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.care_my_records() TO cliniflow_app;

-- Historical visits must remain visible when a service is retired.
CREATE POLICY services_patient_history ON services FOR SELECT TO cliniflow_app
 USING(app_role_context()='patient' AND EXISTS(SELECT FROM appointments a
 WHERE a.clinic_id=services.clinic_id AND a.service_id=services.id));

-- Only an authorized owner or reception staff may search move targets. The current
-- booking is excluded from capacity/conflict counts so a full shift can be moved within.
CREATE FUNCTION public.care_move_slots(aid uuid, day_arg date, current_time_arg timestamptz)
 RETURNS TABLE("slotId" uuid,"startsAt" timestamptz,"serviceId" uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 SELECT s.id,s.starts_at,a.service_id
 FROM public.appointments a JOIN public.shifts oldsh ON oldsh.id=a.shift_id
 JOIN public.shifts sh ON sh.clinic_id=a.clinic_id AND sh.affiliation_id=oldsh.affiliation_id
 JOIN public.slots s ON s.shift_id=sh.id AND s.clinic_id=sh.clinic_id
 JOIN public.affiliations f ON f.id=sh.affiliation_id JOIN public.clinics cl ON cl.id=a.clinic_id
 JOIN public.services v ON v.id=a.service_id AND v.affiliation_id=f.id
 WHERE a.id=aid AND a.status='confirmed' AND a.arrived_at IS NULL AND a.starts_at>current_time_arg
 AND ((public.app_role_context()='patient' AND EXISTS(SELECT FROM public.patient_links l WHERE l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id AND l.user_id=public.app_user_id() AND l.revoked_at IS NULL))
 OR (public.app_role_context()='staff' AND public.app_clinic_id()=a.clinic_id AND EXISTS(SELECT FROM public.memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.clinic_id=a.clinic_id AND m.user_id=public.app_user_id() AND m.status='active' AND r.role IN ('secretary','clinic_admin'))))
 AND sh.local_date=day_arg AND NOT sh.closed AND NOT s.blocked AND s.channel='public'
 AND s.id<>a.slot_id AND s.starts_at>current_time_arg AND f.published AND v.published AND cl.publication_status='published'
 AND NOT EXISTS(SELECT FROM public.appointments b WHERE b.id<>a.id AND b.status NOT IN ('canceled','moved') AND (b.slot_id=s.id OR (b.shift_id=sh.id AND b.patient_id=a.patient_id)))
 AND (SELECT count(*) FROM public.appointments b WHERE b.shift_id=sh.id AND b.id<>a.id AND b.status NOT IN ('canceled','moved'))<sh.cap
 AND NOT EXISTS(SELECT FROM public.reservations r JOIN public.resources res ON res.id=r.resource_id
 WHERE r.active AND r.appointment_id IS DISTINCT FROM a.id AND ((res.kind='practitioner' AND res.owner_ref=f.practitioner_id) OR (res.kind='room' AND res.owner_ref=sh.room_id)) AND r.start_at<s.ends_at AND r.end_at>s.starts_at)
 ORDER BY s.starts_at LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.care_move_slots(uuid,date,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.care_move_slots(uuid,date,timestamptz) TO cliniflow_app;

-- Read a payment flag without disclosing financial details, including delegated bookings.
CREATE FUNCTION public.care_paid(aid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 SELECT EXISTS(SELECT FROM public.care_invoices i JOIN public.appointments a ON a.id=i.appointment_id
 WHERE i.appointment_id=aid AND public.app_role_context()='patient' AND EXISTS(SELECT FROM public.patient_links l WHERE l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id AND l.user_id=public.app_user_id() AND l.revoked_at IS NULL));
$$;
REVOKE ALL ON FUNCTION public.care_paid(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.care_paid(uuid) TO cliniflow_app;

-- A verified Gmail address may be claimed from an authenticated account, not from a public endpoint.
ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check CHECK(purpose IN ('register','reset','verify'));

-- Revalidate the opt-in, recipient, appointment and revision immediately before delivery.
CREATE FUNCTION public.care_reminder_current(aid uuid,rev integer,uid uuid,address text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 SELECT public.app_role_context()='auth' AND EXISTS(SELECT FROM public.appointments a
 JOIN public.patient_links l ON l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id AND l.revoked_at IS NULL
 JOIN public.users u ON u.id=l.user_id JOIN public.care_reminder_preferences p ON p.user_id=u.id
 JOIN public.care_reminder_log g ON g.appointment_id=a.id AND g.revision=a.revision AND g.user_id=u.id
 WHERE a.id=aid AND a.revision=rev AND u.id=uid AND u.verified_identifier=address AND u.status='active'
 AND u.contact_verified_at IS NOT NULL AND u.verification_channel='live' AND p.enabled AND g.sent_at IS NULL
 AND a.status='confirmed' AND a.starts_at>now() AND a.starts_at<=now()+interval '24 hours');
$$;
REVOKE ALL ON FUNCTION public.care_reminder_current(uuid,integer,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.care_reminder_current(uuid,integer,uuid,text) TO cliniflow_app;

-- Edit single-clinic doctor identities only; never change another clinic's shared account.
CREATE FUNCTION public.manage_doctor_account(target_member uuid,expected_name text,new_name text,new_email text,new_hash text,new_specialty text,new_fee integer)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 DECLARE actor uuid:=public.app_user_id(); site uuid:=public.app_clinic_id(); subject uuid; practitioner uuid; affiliation uuid; old_specialty text;
 BEGIN
 IF public.app_role_context()<>'staff' OR actor IS NULL OR site IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.clinic_id=site AND m.user_id=actor AND m.status='active' AND r.role='clinic_admin' FOR SHARE OF m,r;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT u.id,p.id,f.id,f.specialty_code INTO subject,practitioner,affiliation,old_specialty
 FROM public.memberships m JOIN public.users u ON u.id=m.user_id
 JOIN public.practitioners p ON p.user_id=u.id JOIN public.affiliations f ON f.practitioner_id=p.id AND f.clinic_id=site
 WHERE m.id=target_member AND m.clinic_id=site AND u.id<>actor AND u.display_name=expected_name
 AND EXISTS(SELECT FROM public.membership_roles r WHERE r.membership_id=m.id AND r.role='doctor') FOR UPDATE OF m,u,p,f;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM public.memberships WHERE user_id=subject AND id<>target_member)
 OR EXISTS(SELECT FROM public.membership_roles WHERE membership_id=target_member AND role<>'doctor')
 OR EXISTS(SELECT FROM public.affiliations WHERE practitioner_id=practitioner AND id<>affiliation)
 OR EXISTS(SELECT FROM public.patient_links WHERE user_id=subject)
 OR EXISTS(SELECT FROM public.platform_operators WHERE user_id=subject) THEN RETURN false; END IF;
 IF new_specialty IS DISTINCT FROM old_specialty THEN
 PERFORM id FROM public.shifts WHERE affiliation_id=affiliation ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT FROM public.appointments a JOIN public.shifts sh ON sh.id=a.shift_id WHERE sh.affiliation_id=affiliation AND a.status IN ('confirmed','waiting','called','consulting')) THEN RETURN false; END IF;
 UPDATE public.affiliations SET specialty_code=new_specialty WHERE id=affiliation;
 END IF;
 IF (SELECT count(*) FROM public.services WHERE affiliation_id=affiliation AND published)<>1 THEN RETURN false; END IF;
 UPDATE public.services SET price_centimes=new_fee WHERE affiliation_id=affiliation AND published;
 UPDATE public.users SET display_name=new_name,verified_identifier=COALESCE(new_email,verified_identifier),
 contact_verified_at=CASE WHEN new_email IS NULL OR new_email=verified_identifier THEN contact_verified_at END,
 verification_channel=CASE WHEN new_email IS NULL OR new_email=verified_identifier THEN verification_channel END WHERE id=subject;
 UPDATE public.practitioners SET display_name=new_name WHERE id=practitioner;
 IF new_hash IS NOT NULL THEN UPDATE public.credentials SET password_hash=new_hash,updated_at=now() WHERE user_id=subject; IF NOT FOUND THEN RAISE EXCEPTION 'Missing account credentials'; END IF; END IF;
 DELETE FROM public.sessions WHERE user_id=subject;
 DELETE FROM public.auth_challenges WHERE user_id=subject;
 RETURN true;
 END;
$$;
REVOKE ALL ON FUNCTION public.manage_doctor_account(uuid,text,text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_doctor_account(uuid,text,text,text,text,text,integer) TO cliniflow_app;
