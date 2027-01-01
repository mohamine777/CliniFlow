-- Operational changes are additive. Existing visits retain their original ticket numbers.
ALTER TABLE shifts ADD COLUMN closed boolean NOT NULL DEFAULT false;
CREATE TABLE activation_invites (
 id uuid PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES clinics,
 token_digest text UNIQUE NOT NULL, issuer uuid NOT NULL REFERENCES users,
 role text NOT NULL CHECK (role IN ('doctor','secretary','patient')),
 display_name text NOT NULL, patient_id uuid, specialty text REFERENCES specialties,
 fee integer CHECK (fee>=0), expires_at timestamptz NOT NULL,
 consumed_at timestamptz, revoked_at timestamptz,
 FOREIGN KEY (clinic_id,patient_id) REFERENCES patients(clinic_id,id),
 CHECK ((role='patient')=(patient_id IS NOT NULL))
);
CREATE TABLE visit_passes (
 appointment_id uuid PRIMARY KEY, clinic_id uuid NOT NULL,
 token_digest text NOT NULL UNIQUE, issued_by uuid NOT NULL REFERENCES users,
 issued_at timestamptz NOT NULL DEFAULT now(), redeemed_at timestamptz,
 FOREIGN KEY (clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE arrivals (
 appointment_id uuid PRIMARY KEY, clinic_id uuid NOT NULL, checked_by uuid NOT NULL REFERENCES users,
 arrived_at timestamptz NOT NULL, late_minutes integer NOT NULL CHECK(late_minutes>=0),
 method text NOT NULL CHECK(method IN ('qr','manual')),
 FOREIGN KEY (clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
ALTER TABLE activation_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE activation_invites FORCE ROW LEVEL SECURITY;
ALTER TABLE visit_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_passes FORCE ROW LEVEL SECURITY;
ALTER TABLE arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE arrivals FORCE ROW LEVEL SECURITY;
CREATE POLICY invites_staff ON activation_invites FOR ALL TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY passes_staff ON visit_passes FOR ALL TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY passes_owner ON visit_passes FOR ALL TO cliniflow_app
 USING(app_role_context()='patient' AND EXISTS (SELECT FROM appointments a WHERE a.id=appointment_id AND a.clinic_id=visit_passes.clinic_id));
CREATE POLICY arrivals_staff ON arrivals FOR ALL TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY activate_member ON memberships FOR INSERT TO cliniflow_app
 WITH CHECK(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY suspend_member ON memberships FOR UPDATE TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY activate_role ON membership_roles FOR INSERT TO cliniflow_app
 WITH CHECK(app_role_context()='staff' AND clinic_id=app_clinic_id() AND role IN ('doctor','secretary'));
CREATE POLICY provision_service ON services FOR INSERT TO cliniflow_app
 WITH CHECK(app_role_context()='staff' AND clinic_id=app_clinic_id());
GRANT SELECT,INSERT,UPDATE ON activation_invites,visit_passes,arrivals TO cliniflow_app;

-- Invoked with the practitioner and room resources locked. No other clinic data is returned.
CREATE FUNCTION fn_busy_shift(prac uuid, room uuid, begins timestamptz, finishes timestamptz)
 RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.shifts s JOIN public.affiliations f ON f.id=s.affiliation_id
 WHERE NOT s.closed AND (f.practitioner_id=prac OR s.room_id=room)
 AND s.starts_at < finishes AND s.ends_at > begins);
$$;
REVOKE ALL ON FUNCTION fn_busy_shift(uuid,uuid,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_busy_shift(uuid,uuid,timestamptz,timestamptz) TO cliniflow_app;
