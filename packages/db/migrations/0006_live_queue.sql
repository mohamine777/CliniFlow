ALTER TABLE affiliations ADD COLUMN duty text NOT NULL DEFAULT 'off'
 CHECK (duty IN ('off','available','break','operating','delayed'));
ALTER TABLE appointments
 ADD COLUMN priority_state text NOT NULL DEFAULT 'normal' CHECK(priority_state IN ('normal','requested','approved','declined')),
 ADD COLUMN deferred_until timestamptz,
 ADD COLUMN call_seq bigint;
CREATE SEQUENCE live_call_sequence;
GRANT USAGE ON SEQUENCE live_call_sequence TO cliniflow_app;
CREATE INDEX live_queue ON appointments(clinic_id,shift_id,status,starts_at)
 WHERE status IN ('waiting','called','consulting');
-- Global uniqueness prevents a practitioner working at two clinics from taking concurrent calls.
CREATE TABLE live_claims(
 practitioner_id uuid PRIMARY KEY REFERENCES practitioners,
 clinic_id uuid NOT NULL REFERENCES clinics,
 appointment_id uuid NOT NULL UNIQUE,
 FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE screen_keys(
 clinic_id uuid PRIMARY KEY REFERENCES clinics,
 digest text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
ALTER TABLE live_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_claims FORCE ROW LEVEL SECURITY;
ALTER TABLE screen_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE screen_keys FORCE ROW LEVEL SECURITY;
CREATE POLICY claim_scope ON live_claims FOR ALL TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
CREATE POLICY screen_scope ON screen_keys FOR ALL TO cliniflow_app
 USING(app_role_context()='staff' AND clinic_id=app_clinic_id());
GRANT SELECT, INSERT, DELETE, UPDATE ON live_claims,screen_keys TO cliniflow_app;
