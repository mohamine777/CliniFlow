ALTER TABLE appointments ADD COLUMN moved_from uuid UNIQUE REFERENCES appointments(id);
CREATE TABLE clinic_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),applicant uuid NOT NULL REFERENCES users,
 name text NOT NULL,wilaya text NOT NULL,commune text NOT NULL,address text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewed_by uuid REFERENCES users,reason text,clinic_id uuid REFERENCES clinics,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX clinic_pending ON clinic_requests(applicant,lower(name)) WHERE status='pending';
CREATE TABLE family_shares(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL REFERENCES users,viewer uuid NOT NULL REFERENCES users,
 accepted_at timestamptz,revoked_at timestamptz,expires_at timestamptz NOT NULL,
 CHECK(owner_id<>viewer)
);
CREATE UNIQUE INDEX family_active ON family_shares(owner_id,viewer) WHERE revoked_at IS NULL;
CREATE TABLE reminder_preferences(user_id uuid PRIMARY KEY REFERENCES users, enabled boolean NOT NULL);
CREATE TABLE wait_entries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),slot_id uuid NOT NULL REFERENCES slots,user_id uuid NOT NULL REFERENCES users,
 service_id uuid NOT NULL REFERENCES services,position bigint GENERATED ALWAYS AS IDENTITY,
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','offered','expired','claimed','left')),until_at timestamptz
);
CREATE UNIQUE INDEX one_offer ON wait_entries(slot_id) WHERE state='offered';
CREATE UNIQUE INDEX one_entry ON wait_entries(slot_id,user_id) WHERE state IN ('waiting','offered');
CREATE INDEX wait_order ON wait_entries(slot_id,position) WHERE state IN ('waiting','offered');
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['clinic_requests','family_shares','reminder_preferences','wait_entries'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON %I FROM cliniflow_app',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO cliniflow_app',t);
 END LOOP;
END $$;
CREATE FUNCTION is_market_operator() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT app_role_context()='operator' AND EXISTS(SELECT FROM platform_operators WHERE user_id=app_user_id() AND active)
$$;
CREATE POLICY apply_clinic ON clinic_requests FOR INSERT TO cliniflow_app WITH CHECK(applicant=app_user_id() AND status='pending');
CREATE POLICY see_application ON clinic_requests FOR SELECT TO cliniflow_app USING(applicant=app_user_id() OR is_market_operator());
CREATE POLICY decide_application ON clinic_requests FOR UPDATE TO cliniflow_app USING(is_market_operator() AND applicant<>app_user_id()) WITH CHECK(is_market_operator());
CREATE POLICY provision_admin ON memberships FOR INSERT TO cliniflow_app WITH CHECK(is_market_operator());
CREATE POLICY provision_admin_role ON membership_roles FOR INSERT TO cliniflow_app WITH CHECK(is_market_operator() AND role='clinic_admin');
CREATE POLICY family_members ON family_shares FOR ALL TO cliniflow_app USING(app_user_id() IN (owner_id,viewer));
CREATE POLICY reminders_owner ON reminder_preferences FOR ALL TO cliniflow_app USING(user_id=app_user_id());
CREATE POLICY wait_owner ON wait_entries FOR ALL TO cliniflow_app USING(user_id=app_user_id());
-- A delegation grants only this projected schedule. It never creates a patient_link.
CREATE FUNCTION family_schedule() RETURNS TABLE(relative text,starts_at timestamptz,clinic text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.display_name,a.starts_at,c.name FROM public.family_shares f
 JOIN public.users u ON u.id=f.owner_id JOIN public.patient_links l ON l.user_id=f.owner_id AND l.scope='self' AND l.revoked_at IS NULL
 JOIN public.appointments a ON a.patient_id=l.patient_id AND a.clinic_id=l.clinic_id
 JOIN public.clinics c ON c.id=a.clinic_id
 WHERE f.viewer=public.app_user_id() AND f.revoked_at IS NULL AND f.accepted_at IS NOT NULL AND a.status='confirmed'
$$;
-- Advance under one per-slot lock. Caller holds the same lock through allocation.
CREATE FUNCTION advance_wait(sid uuid,at_time timestamptz) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE start_time timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(sid::text,6));
 SELECT s.starts_at INTO start_time FROM public.slots s JOIN public.shifts h ON h.id=s.shift_id
 JOIN public.affiliations f ON f.id=h.affiliation_id JOIN public.clinics c ON c.id=s.clinic_id
 WHERE s.id=sid AND s.channel='public' AND NOT s.blocked AND NOT h.closed AND f.published AND c.publication_status='published';
 UPDATE public.wait_entries SET state='expired' WHERE slot_id=sid AND state IN ('waiting','offered') AND
 (start_time IS NULL OR start_time<=at_time OR (state='offered' AND until_at<=at_time));
 IF start_time IS NULL OR start_time<=at_time OR EXISTS(SELECT FROM public.wait_entries WHERE slot_id=sid AND state='offered') THEN RETURN; END IF;
 IF NOT public.fn_base_slot_bookable(sid,at_time) OR NOT public.fn_room_open(sid) THEN RETURN; END IF;
 UPDATE public.wait_entries w SET state='expired' WHERE w.slot_id=sid AND w.state='waiting' AND
 (NOT EXISTS(SELECT FROM public.services v WHERE v.id=w.service_id AND v.published)
 OR EXISTS(SELECT FROM public.appointments a JOIN public.patient_links l ON l.patient_id=a.patient_id AND l.user_id=w.user_id AND l.scope='self' AND l.revoked_at IS NULL JOIN public.slots s ON s.shift_id=a.shift_id WHERE s.id=sid AND a.status NOT IN ('moved','canceled')));
 UPDATE public.wait_entries SET state='offered',until_at=least(start_time,at_time+interval '10 minutes')
 WHERE id=(SELECT id FROM public.wait_entries WHERE slot_id=sid AND state='waiting' ORDER BY position LIMIT 1);
END $$;
CREATE FUNCTION wait_tick(at_time timestamptz) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE sid uuid;
BEGIN
 FOR sid IN SELECT DISTINCT slot_id FROM public.wait_entries WHERE state IN ('waiting','offered') ORDER BY slot_id LOOP
 PERFORM public.advance_wait(sid,at_time);
 END LOOP;
END $$;
CREATE FUNCTION wait_blocked(sid uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.wait_entries WHERE slot_id=sid AND state IN ('waiting','offered'))
$$;
CREATE OR REPLACE FUNCTION fn_is_slot_bookable(uuid,timestamptz) RETURNS boolean LANGUAGE sql AS $$
 SELECT public.fn_base_slot_bookable($1,$2) AND public.fn_room_open($1) AND NOT public.wait_blocked($1)
$$;
REVOKE ALL ON FUNCTION family_schedule(),advance_wait(uuid,timestamptz),wait_tick(timestamptz),wait_blocked(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION family_schedule(),advance_wait(uuid,timestamptz),wait_tick(timestamptz),wait_blocked(uuid) TO cliniflow_app;
