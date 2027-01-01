-- Durable, separate password-login budgets. Store only keyed digests, never identifiers or IPs.
CREATE TABLE public.login_throttle (
  bucket text PRIMARY KEY CHECK (bucket ~ '^[0-9a-f]{64}$'),
  scope text NOT NULL CHECK (scope IN ('source','account')),
  window_start timestamptz NOT NULL DEFAULT clock_timestamp(),
  hits integer NOT NULL CHECK (hits > 0)
);
CREATE INDEX login_throttle_expiry ON public.login_throttle(window_start);
ALTER TABLE public.login_throttle ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_throttle FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.login_throttle FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.login_throttle TO cliniflow_app;
CREATE POLICY login_throttle_auth ON public.login_throttle FOR ALL TO cliniflow_app
 USING(public.app_role_context()='auth') WITH CHECK(public.app_role_context()='auth');
