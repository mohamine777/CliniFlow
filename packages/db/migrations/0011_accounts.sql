-- Profile changes and removal belong to one clinic. The underlying identity
-- is shared across memberships and remains available for historical records.
ALTER TABLE affiliations ADD COLUMN public_name text;
ALTER TABLE memberships ADD COLUMN removed_at timestamptz,
 ADD CHECK(removed_at IS NULL OR status='suspended');
ALTER TABLE activation_invites ADD COLUMN account_id uuid REFERENCES users(id);
CREATE UNIQUE INDEX one_pending_setup ON activation_invites(account_id)
 WHERE account_id IS NOT NULL AND revoked_at IS NULL AND consumed_at IS NULL;
CREATE POLICY edit_service_rate ON services FOR UPDATE TO cliniflow_app
 USING (app_role_context()='staff' AND clinic_id=app_clinic_id() AND EXISTS(
 SELECT FROM memberships m JOIN membership_roles r ON r.membership_id=m.id
 WHERE m.clinic_id=services.clinic_id AND m.user_id=app_user_id()
 AND m.status='active' AND r.role='clinic_admin'));
