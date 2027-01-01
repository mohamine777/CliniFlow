-- Additive migration. No changes to existing patient data.
CREATE FUNCTION care_role(cid uuid, roles text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT app_role_context()='staff' AND app_clinic_id()=cid AND EXISTS(
 SELECT FROM memberships m JOIN membership_roles r ON r.membership_id=m.id
 WHERE m.clinic_id=cid AND m.user_id=app_user_id() AND m.status='active' AND r.role=ANY(roles));
$$;
CREATE FUNCTION care_doctor(aid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM appointments a JOIN shifts s ON s.id=a.shift_id
 JOIN affiliations f ON f.id=s.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id
 WHERE a.id=aid AND p.user_id=app_user_id() AND care_role(a.clinic_id,ARRAY['doctor']));
$$;
CREATE FUNCTION care_self(aid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT app_role_context()='patient' AND EXISTS(SELECT FROM appointments a JOIN patient_links l ON l.patient_id=a.patient_id AND l.clinic_id=a.clinic_id
 WHERE a.id=aid AND l.user_id=app_user_id() AND l.scope='self' AND l.revoked_at IS NULL);
$$;
CREATE TABLE care_records(
 appointment_id uuid PRIMARY KEY REFERENCES appointments,
 diagnosis text NOT NULL CHECK(length(diagnosis) BETWEEN 1 AND 4000),
 notes text NOT NULL CHECK(length(notes)<=8000),
 prescription text NOT NULL CHECK(length(prescription)<=8000),
 published_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE care_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_records FORCE ROW LEVEL SECURITY;
CREATE POLICY care_record_read ON care_records FOR SELECT TO cliniflow_app USING(care_doctor(appointment_id) OR (published_at IS NOT NULL AND care_self(appointment_id)));
CREATE POLICY care_record_insert ON care_records FOR INSERT TO cliniflow_app WITH CHECK(care_doctor(appointment_id));
CREATE POLICY care_record_update ON care_records FOR UPDATE TO cliniflow_app USING(care_doctor(appointment_id) AND published_at IS NULL) WITH CHECK(care_doctor(appointment_id));
REVOKE DELETE ON care_records FROM cliniflow_app;

CREATE TABLE care_profiles(
 practitioner_id uuid PRIMARY KEY REFERENCES practitioners,
 bio text NOT NULL CHECK(length(bio)<=2000), qualifications text NOT NULL CHECK(length(qualifications)<=1500),
 photo text NOT NULL CHECK(length(photo)<=120000)
);
ALTER TABLE care_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY care_profile_read ON care_profiles FOR SELECT TO cliniflow_app USING(EXISTS(SELECT FROM practitioners p WHERE p.id=practitioner_id AND (p.user_id=app_user_id() OR EXISTS(SELECT FROM affiliations f JOIN clinics c ON c.id=f.clinic_id WHERE f.practitioner_id=p.id AND f.published AND c.publication_status='published'))));
CREATE POLICY care_profile_insert ON care_profiles FOR INSERT TO cliniflow_app WITH CHECK(app_role_context()='staff' AND EXISTS(SELECT FROM practitioners p WHERE p.id=practitioner_id AND p.user_id=app_user_id() AND EXISTS(SELECT FROM affiliations f WHERE f.practitioner_id=p.id AND care_role(f.clinic_id,ARRAY['doctor']))));
CREATE POLICY care_profile_update ON care_profiles FOR UPDATE TO cliniflow_app USING(app_role_context()='staff' AND EXISTS(SELECT FROM practitioners p WHERE p.id=practitioner_id AND p.user_id=app_user_id() AND EXISTS(SELECT FROM affiliations f WHERE f.practitioner_id=p.id AND care_role(f.clinic_id,ARRAY['doctor']))));
REVOKE DELETE ON care_profiles FROM cliniflow_app;

CREATE TABLE care_invoices(
 appointment_id uuid PRIMARY KEY REFERENCES appointments, clinic_id uuid NOT NULL REFERENCES clinics,
 amount integer NOT NULL CHECK(amount>=0), method text NOT NULL CHECK(method IN ('cash','card')),
 invoice_no uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 received_by uuid NOT NULL REFERENCES users, paid_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE care_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY care_invoice_read ON care_invoices FOR SELECT TO cliniflow_app USING(care_role(clinic_id,ARRAY['secretary','clinic_admin']) OR care_self(appointment_id));
CREATE POLICY care_invoice_insert ON care_invoices FOR INSERT TO cliniflow_app WITH CHECK(care_role(clinic_id,ARRAY['secretary','clinic_admin']) AND received_by=app_user_id() AND EXISTS(SELECT FROM appointments a WHERE a.id=appointment_id AND a.clinic_id=care_invoices.clinic_id AND a.fee_centimes_snapshot=amount AND a.status<>'canceled'));
REVOKE UPDATE,DELETE ON care_invoices FROM cliniflow_app;
CREATE FUNCTION care_protect_paid() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 BEGIN
 IF NEW.status IN ('canceled','moved') AND OLD.status<>NEW.status AND EXISTS(SELECT FROM public.care_invoices WHERE appointment_id=OLD.id) THEN
 RAISE EXCEPTION 'Paid appointment requires refund handling' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
 END;
$$;
CREATE TRIGGER care_paid_guard BEFORE UPDATE OF status ON appointments FOR EACH ROW EXECUTE FUNCTION care_protect_paid();

CREATE TABLE care_surgeries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), appointment_id uuid NOT NULL REFERENCES appointments,
 room_id uuid NOT NULL REFERENCES rooms, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 procedure_name text NOT NULL CHECK(length(procedure_name) BETWEEN 1 AND 2000),
 doctor_reservation uuid NOT NULL REFERENCES reservations, room_reservation uuid NOT NULL REFERENCES reservations,
 canceled_at timestamptz
);
ALTER TABLE care_surgeries ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_surgeries FORCE ROW LEVEL SECURITY;
CREATE POLICY care_surgery_read ON care_surgeries FOR SELECT TO cliniflow_app USING(care_doctor(appointment_id));
CREATE POLICY care_surgery_insert ON care_surgeries FOR INSERT TO cliniflow_app WITH CHECK(care_doctor(appointment_id));
CREATE POLICY care_surgery_update ON care_surgeries FOR UPDATE TO cliniflow_app USING(care_doctor(appointment_id));
REVOKE DELETE ON care_surgeries FROM cliniflow_app;

CREATE TABLE care_family(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES users,
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 100), relationship text NOT NULL CHECK(relationship IN ('child','parent','spouse','other'))
);
CREATE TABLE care_family_map(
 family_id uuid NOT NULL REFERENCES care_family, clinic_id uuid NOT NULL, patient_id uuid NOT NULL,
 PRIMARY KEY(family_id,clinic_id), UNIQUE(clinic_id,patient_id),
 FOREIGN KEY(clinic_id,patient_id) REFERENCES patients(clinic_id,id)
);
ALTER TABLE care_family ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_family FORCE ROW LEVEL SECURITY;
CREATE POLICY care_family_owner ON care_family FOR ALL TO cliniflow_app USING(owner_id=app_user_id() AND app_role_context() IN ('patient','booking'));
ALTER TABLE care_family_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_family_map FORCE ROW LEVEL SECURITY;
CREATE POLICY care_family_mapping ON care_family_map FOR ALL TO cliniflow_app USING(app_role_context()='booking' AND clinic_id=app_clinic_id() AND EXISTS(SELECT FROM care_family f WHERE f.id=family_id AND f.owner_id=app_user_id()));
REVOKE DELETE,UPDATE ON care_family_map FROM cliniflow_app;

CREATE TABLE care_ratings(
 appointment_id uuid PRIMARY KEY REFERENCES appointments, affiliation_id uuid NOT NULL REFERENCES affiliations,
 clinic_id uuid NOT NULL REFERENCES clinics,
 doctor_score smallint NOT NULL CHECK(doctor_score BETWEEN 1 AND 5), clinic_score smallint NOT NULL CHECK(clinic_score BETWEEN 1 AND 5)
);
ALTER TABLE care_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_ratings FORCE ROW LEVEL SECURITY;
CREATE POLICY care_rating_self ON care_ratings FOR SELECT TO cliniflow_app USING(care_self(appointment_id));
CREATE POLICY care_rating_insert ON care_ratings FOR INSERT TO cliniflow_app WITH CHECK(care_self(appointment_id) AND EXISTS(SELECT FROM appointments a JOIN shifts s ON s.id=a.shift_id WHERE a.id=appointment_id AND a.status='completed' AND a.clinic_id=care_ratings.clinic_id AND s.affiliation_id=care_ratings.affiliation_id));
REVOKE UPDATE,DELETE ON care_ratings FROM cliniflow_app;
CREATE FUNCTION care_rating_summary(aid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('doctorAverage',(SELECT round(avg(doctor_score),1) FROM public.care_ratings WHERE affiliation_id=aid),
 'doctorCount',(SELECT count(*) FROM public.care_ratings WHERE affiliation_id=aid),
 'clinicAverage',(SELECT round(avg(clinic_score),1) FROM public.care_ratings WHERE clinic_id=f.clinic_id),
 'clinicCount',(SELECT count(*) FROM public.care_ratings WHERE clinic_id=f.clinic_id))
 FROM public.affiliations f JOIN public.clinics c ON c.id=f.clinic_id
 WHERE f.id=aid AND f.published AND c.publication_status='published';
$$;
REVOKE ALL ON FUNCTION care_rating_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_rating_summary(uuid) TO cliniflow_app;

-- Transactional move/cancel, with explicit actor validation even under definer privileges.
CREATE FUNCTION care_move(aid uuid, expected integer, target uuid, current_time_arg timestamptz)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 DECLARE a public.appointments%ROWTYPE; s public.slots%ROWTYPE; sh public.shifts%ROWTYPE; oldsh public.shifts%ROWTYPE;
 f public.affiliations%ROWTYPE; actor uuid:=public.app_user_id(); desk boolean; seq integer; rescount integer;
 BEGIN
 SELECT * INTO a FROM public.appointments WHERE id=aid;
 IF NOT FOUND OR actor IS NULL THEN RETURN false; END IF;
 desk:=public.app_role_context()='staff' AND public.app_clinic_id()=a.clinic_id AND EXISTS(SELECT FROM public.memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.clinic_id=a.clinic_id AND m.user_id=actor AND m.status='active' AND r.role IN ('secretary','clinic_admin'));
 IF NOT desk AND NOT (public.app_role_context()='patient' AND EXISTS(SELECT FROM public.patient_links l WHERE l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id AND l.user_id=actor AND l.revoked_at IS NULL)) THEN RETURN false; END IF;
 IF target IS NOT NULL THEN
 SELECT * INTO s FROM public.slots WHERE id=target AND clinic_id=a.clinic_id;
 IF NOT FOUND THEN RETURN false; END IF;
 END IF;
 PERFORM id FROM public.shifts WHERE id=a.shift_id OR id=s.shift_id ORDER BY id FOR UPDATE;
 SELECT * INTO a FROM public.appointments WHERE id=aid FOR UPDATE;
 IF a.revision<>expected OR a.status<>'confirmed' OR a.starts_at<=current_time_arg OR a.arrived_at IS NOT NULL THEN RETURN false; END IF;
 IF target IS NULL THEN
 IF EXISTS(SELECT FROM public.care_invoices WHERE appointment_id=aid) THEN RETURN false; END IF;
 UPDATE public.appointments SET status='canceled',revision=revision+1,canceled_at=current_time_arg,cancel_reason='requested' WHERE id=aid;
 UPDATE public.reservations SET active=false WHERE appointment_id=aid AND kind='appointment' AND active;
 ELSE
 SELECT * INTO s FROM public.slots WHERE id=target AND clinic_id=a.clinic_id FOR UPDATE;
 SELECT * INTO sh FROM public.shifts WHERE id=s.shift_id;
 SELECT * INTO oldsh FROM public.shifts WHERE id=a.shift_id;
 SELECT * INTO f FROM public.affiliations WHERE id=sh.affiliation_id;
 IF s.id=a.slot_id OR s.blocked OR s.channel<>'public' OR s.starts_at<=current_time_arg OR sh.closed OR sh.affiliation_id<>oldsh.affiliation_id OR NOT f.published
 OR NOT EXISTS(SELECT FROM public.services v JOIN public.clinics c ON c.id=v.clinic_id WHERE v.id=a.service_id AND v.affiliation_id=f.id AND v.published AND c.publication_status='published')
 OR EXISTS(SELECT FROM public.appointments b WHERE b.id<>aid AND b.status NOT IN ('canceled','moved') AND (b.slot_id=s.id OR (b.shift_id=sh.id AND b.patient_id=a.patient_id)))
 OR (SELECT count(*) FROM public.appointments b WHERE b.shift_id=sh.id AND b.id<>aid AND b.status NOT IN ('canceled','moved'))>=sh.cap THEN RETURN false; END IF;
 PERFORM id FROM public.resources WHERE (kind='practitioner' AND owner_ref=f.practitioner_id) OR (kind='room' AND owner_ref=sh.room_id) ORDER BY id FOR UPDATE;
 SELECT count(*) INTO rescount FROM public.resources WHERE active AND ((kind='practitioner' AND owner_ref=f.practitioner_id) OR (kind='room' AND owner_ref=sh.room_id));
 IF rescount<>2 THEN RETURN false; END IF;
 UPDATE public.reservations SET active=false WHERE appointment_id=aid AND kind='appointment' AND active;
 INSERT INTO public.reservations(id,resource_id,clinic_id,appointment_id,start_at,end_at,kind)
 SELECT gen_random_uuid(),id,a.clinic_id,aid,s.starts_at,s.ends_at,'appointment' FROM public.resources WHERE active AND ((kind='practitioner' AND owner_ref=f.practitioner_id) OR (kind='room' AND owner_ref=sh.room_id));
 INSERT INTO public.daily_counters(clinic_id,local_date,prefix,last_value) VALUES(a.clinic_id,sh.local_date,f.ticket_prefix,1)
 ON CONFLICT(clinic_id,local_date,prefix) DO UPDATE SET last_value=daily_counters.last_value+1 RETURNING last_value INTO seq;
 UPDATE public.appointments SET shift_id=sh.id,slot_id=s.id,starts_at=s.starts_at,ends_at=s.ends_at,revision=revision+1,ticket_number=f.ticket_prefix||'-'||lpad(seq::text,greatest(3,length(seq::text)),'0') WHERE id=aid;
 END IF;
 DELETE FROM public.visit_passes WHERE appointment_id=aid;
 INSERT INTO public.audit_events(id,actor_user_id,clinic_id,object_type,object_id,action,metadata) VALUES(gen_random_uuid(),actor,a.clinic_id,'appointment',aid,CASE WHEN target IS NULL THEN 'booking.canceled' ELSE 'booking.rescheduled' END,'{}');
 INSERT INTO public.outbox_events(id,clinic_id,event_type,event_version,payload) VALUES(gen_random_uuid(),a.clinic_id,'booking.changed',1,jsonb_build_object('bookingId',aid,'clinicId',a.clinic_id,'revision',expected+1,'status',CASE WHEN target IS NULL THEN 'canceled' ELSE 'confirmed' END,'occurredAt',current_time_arg));
 RETURN true;
 END;
$$;
REVOKE ALL ON FUNCTION care_move(uuid,integer,uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_move(uuid,integer,uuid,timestamptz) TO cliniflow_app;

CREATE TABLE care_reminder_preferences(user_id uuid PRIMARY KEY REFERENCES users, enabled boolean NOT NULL);
ALTER TABLE care_reminder_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_reminder_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY care_reminder_self ON care_reminder_preferences FOR ALL TO cliniflow_app USING(app_role_context()='patient' AND user_id=app_user_id());
CREATE TABLE care_reminder_log(appointment_id uuid REFERENCES appointments,revision integer NOT NULL,user_id uuid REFERENCES users, claimed_at timestamptz NOT NULL DEFAULT now(),sent_at timestamptz,PRIMARY KEY(appointment_id,revision,user_id));
ALTER TABLE care_reminder_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_reminder_log FORCE ROW LEVEL SECURITY;
-- No direct application access; claim once before attempting delivery.
REVOKE ALL ON care_reminder_log FROM cliniflow_app;
CREATE FUNCTION care_claim_reminder() RETURNS TABLE(aid uuid, rev integer, uid uuid, email text, locale text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 BEGIN
 IF public.app_role_context()<>'auth' THEN RETURN; END IF;
 RETURN QUERY WITH eligible AS (
 SELECT DISTINCT a.id,a.revision,u.id AS user_id,u.verified_identifier,u.preferred_locale
 FROM public.appointments a JOIN public.patient_links l ON l.clinic_id=a.clinic_id AND l.patient_id=a.patient_id
 JOIN public.users u ON u.id=l.user_id JOIN public.care_reminder_preferences p ON p.user_id=u.id
 WHERE a.status='confirmed' AND a.starts_at>now() AND a.starts_at<=now()+interval '24 hours'
 AND l.revoked_at IS NULL AND p.enabled AND u.status='active' AND u.contact_verified_at IS NOT NULL AND u.verification_channel='live' AND u.verified_identifier LIKE '%@%'
 AND NOT EXISTS(SELECT FROM public.care_reminder_log g WHERE g.appointment_id=a.id AND g.revision=a.revision AND g.user_id=u.id)
 LIMIT 1
 ), claimed AS (
 INSERT INTO public.care_reminder_log(appointment_id,revision,user_id) SELECT id,revision,user_id FROM eligible ON CONFLICT DO NOTHING RETURNING *
 )
 SELECT e.id,e.revision,e.user_id,e.verified_identifier,e.preferred_locale FROM eligible e JOIN claimed c ON c.appointment_id=e.id AND c.revision=e.revision AND c.user_id=e.user_id;
 END;
$$;
REVOKE ALL ON FUNCTION care_claim_reminder() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_claim_reminder() TO cliniflow_app;
CREATE FUNCTION care_finish_reminder(aid uuid,rev integer,uid uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 UPDATE public.care_reminder_log SET sent_at=now() WHERE public.app_role_context()='auth' AND appointment_id=aid AND revision=rev AND user_id=uid;
$$;
REVOKE ALL ON FUNCTION care_finish_reminder(uuid,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_finish_reminder(uuid,integer,uuid) TO cliniflow_app;
