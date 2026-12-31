-- Care is scoped to a specific visit and its assigned clinician. Revocation
-- of the membership takes effect on subsequent reads as well as writes.
CREATE FUNCTION can_chart(cid uuid,visit uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT app_role_context()='staff' AND cid=app_clinic_id() AND EXISTS(
 SELECT FROM appointments a JOIN shifts sh ON sh.id=a.shift_id
 JOIN affiliations f ON f.id=sh.affiliation_id JOIN practitioners p ON p.id=f.practitioner_id
 JOIN memberships m ON m.clinic_id=cid AND m.user_id=p.user_id
 JOIN membership_roles mr ON mr.membership_id=m.id
 WHERE a.id=visit AND a.clinic_id=cid AND a.status IN ('consulting','completed')
 AND p.user_id=app_user_id() AND m.status='active' AND mr.role='doctor')
$$;
CREATE TABLE note_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),clinic_id uuid NOT NULL,visit_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('note','summary','prescription')),version integer NOT NULL CHECK(version>0),
 author uuid NOT NULL REFERENCES users,template text NOT NULL,content jsonb NOT NULL,
 created_at timestamptz NOT NULL,reason text,
 CHECK(version=1 OR reason IS NOT NULL),
 UNIQUE(visit_id,kind,version),UNIQUE(clinic_id,visit_id,id),
 FOREIGN KEY(clinic_id,visit_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE clinical_documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),clinic_id uuid NOT NULL,visit_id uuid NOT NULL,
 note_id uuid UNIQUE NOT NULL,kind text NOT NULL CHECK(kind IN ('summary','prescription')),
 version integer NOT NULL,content jsonb NOT NULL,reviewer uuid NOT NULL REFERENCES users,
 released_at timestamptz NOT NULL,withdrawn_at timestamptz,
 FOREIGN KEY(clinic_id,visit_id,note_id) REFERENCES note_versions(clinic_id,visit_id,id)
);
CREATE UNIQUE INDEX one_current_document ON clinical_documents(visit_id,kind) WHERE withdrawn_at IS NULL;
CREATE TABLE surgeries(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),clinic_id uuid NOT NULL,visit_id uuid NOT NULL,
 patient_id uuid NOT NULL,author uuid NOT NULL REFERENCES users,plan text NOT NULL,
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 block_start timestamptz NOT NULL,block_end timestamptz NOT NULL,
 cancelled_at timestamptz,cancel_reason text,
 CHECK(block_start<=starts_at AND starts_at<ends_at AND ends_at<=block_end),
 FOREIGN KEY(clinic_id,visit_id) REFERENCES appointments(clinic_id,id),
 FOREIGN KEY(clinic_id,patient_id) REFERENCES patients(clinic_id,id),
 UNIQUE(clinic_id,id),
 EXCLUDE USING gist(patient_id WITH =,tstzrange(block_start,block_end,'[)') WITH &&) WHERE(cancelled_at IS NULL)
);
ALTER TABLE reservations ADD COLUMN surgery_id uuid,
 ADD FOREIGN KEY(clinic_id,surgery_id) REFERENCES surgeries(clinic_id,id);
CREATE INDEX surgical_allocations ON reservations(surgery_id) WHERE surgery_id IS NOT NULL;
CREATE TABLE theatre_catalog(
 clinic_id uuid NOT NULL REFERENCES clinics,resource_id uuid NOT NULL REFERENCES resources,
 role text NOT NULL CHECK(role IN ('surgeon','anesthesia','theatre','equipment')),
 label text NOT NULL,PRIMARY KEY(clinic_id,resource_id)
);
-- The anesthesia unit is a separately bookable team, never an inferred doctor qualification.
ALTER TABLE resources DROP CONSTRAINT resources_kind_check;
ALTER TABLE resources ADD CHECK(kind IN ('practitioner','room','equipment','anesthesia'));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['note_versions','clinical_documents','surgeries','theatre_catalog'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON %I FROM cliniflow_app',t);
 EXECUTE format('GRANT SELECT ON %I TO cliniflow_app',t);
 IF t<>'theatre_catalog' THEN
 EXECUTE format('GRANT INSERT ON %I TO cliniflow_app',t);
 EXECUTE format('CREATE POLICY chart_scope ON %I FOR ALL TO cliniflow_app USING(can_chart(clinic_id,visit_id))',t);
 END IF;
 END LOOP;
END $$;
GRANT UPDATE(withdrawn_at) ON clinical_documents TO cliniflow_app;
GRANT UPDATE(cancelled_at,cancel_reason) ON surgeries TO cliniflow_app;
CREATE POLICY theatre_read ON theatre_catalog FOR SELECT TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY released_self ON clinical_documents FOR SELECT TO cliniflow_app
 USING(app_role_context()='patient' AND withdrawn_at IS NULL AND EXISTS(
 SELECT FROM appointments a JOIN patient_links l ON l.patient_id=a.patient_id AND l.clinic_id=a.clinic_id
 WHERE a.id=clinical_documents.visit_id AND a.clinic_id=clinical_documents.clinic_id
 AND l.user_id=app_user_id() AND l.scope='self' AND l.revoked_at IS NULL));
-- Only populate the known synthetic fixtures on upgrades and fresh demo seeds.
CREATE FUNCTION install_demo_theatre() RETURNS void LANGUAGE plpgsql AS $$
DECLARE cid uuid:='20000000-0000-4000-8000-000000000001';
BEGIN
 IF NOT EXISTS(SELECT FROM affiliations WHERE clinic_id=cid AND id='31000000-0000-4000-8000-000000000001' AND practitioner_id='30000000-0000-4000-8000-000000000001') THEN RETURN; END IF;
 INSERT INTO resources(id,kind,owner_ref) VALUES
 ('85000000-0000-4000-8000-000000000001','anesthesia','86000000-0000-4000-8000-000000000001'),
 ('85000000-0000-4000-8000-000000000002','equipment','86000000-0000-4000-8000-000000000002')
 ON CONFLICT DO NOTHING;
 INSERT INTO theatre_catalog VALUES
 (cid,'50000000-0000-4000-8000-000000000001','surgeon','D1 · DEMO'),
 (cid,'50000000-0000-4000-8000-000000000004','theatre','05 · DEMO'),
 (cid,'85000000-0000-4000-8000-000000000001','anesthesia','A · DEMO'),
 (cid,'85000000-0000-4000-8000-000000000002','equipment','Kit A · DEMO')
 ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION install_demo_theatre() FROM PUBLIC,cliniflow_app;
SELECT install_demo_theatre();
-- Include room blocks in public and desk availability, even for other doctors.
ALTER FUNCTION fn_is_slot_bookable(uuid,timestamptz) RENAME TO fn_base_slot_bookable;
CREATE FUNCTION fn_room_open(sid uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT NOT EXISTS(SELECT FROM public.slots s JOIN public.shifts sh ON sh.id=s.shift_id
 JOIN public.resources r ON r.owner_ref=sh.room_id AND r.kind='room'
 JOIN public.reservations b ON b.resource_id=r.id
 WHERE s.id=sid AND b.active AND b.start_at<s.ends_at AND b.end_at>s.starts_at)
$$;
CREATE FUNCTION fn_is_slot_bookable(uuid,timestamptz) RETURNS boolean LANGUAGE sql AS $$
 SELECT public.fn_base_slot_bookable($1,$2) AND public.fn_room_open($1)
$$;
REVOKE ALL ON FUNCTION fn_room_open(uuid),fn_is_slot_bookable(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_room_open(uuid),fn_is_slot_bookable(uuid,timestamptz) TO cliniflow_app;
