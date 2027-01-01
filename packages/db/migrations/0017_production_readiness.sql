-- The restricted runtime must never alter the migration ledger.
REVOKE ALL ON public.schema_migrations FROM PUBLIC, cliniflow_app;
GRANT SELECT ON public.schema_migrations TO cliniflow_app;
-- Permit neither application role to create objects in the application schema.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, cliniflow_app;
