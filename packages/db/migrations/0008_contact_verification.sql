-- Keep legacy usernames and unverified medical-file contacts out of recovery.
ALTER TABLE users ADD COLUMN contact_verified_at timestamptz;
CREATE TABLE auth_challenges (
 target text NOT NULL, purpose text NOT NULL CHECK (purpose IN ('register','reset')),
 nonce uuid NOT NULL, proof text NOT NULL, expires_at timestamptz NOT NULL,
 attempts smallint NOT NULL DEFAULT 0, user_id uuid REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(target,purpose)
);
CREATE TABLE auth_throttle (
 bucket text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT clock_timestamp(),
 hits integer NOT NULL DEFAULT 1, last_hit timestamptz NOT NULL DEFAULT clock_timestamp()
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['auth_challenges','auth_throttle'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO cliniflow_app',t);
 EXECUTE format('CREATE POLICY auth_only ON %I FOR ALL TO cliniflow_app USING (app_role_context()=''auth'') WITH CHECK (app_role_context()=''auth'')',t);
 END LOOP;
END $$;
ALTER TABLE users ADD COLUMN verification_channel text CHECK (verification_channel IN ('capture','live'));
