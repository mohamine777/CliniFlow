-- Restrict each provisioning statement to the approved application and applicant.
CREATE POLICY provision_room ON rooms FOR INSERT TO cliniflow_app WITH CHECK(
 is_market_operator() AND code='01' AND EXISTS(SELECT FROM clinic_requests q WHERE q.clinic_id=rooms.clinic_id AND q.status='approved' AND q.reviewed_by=app_user_id()));
ALTER POLICY provision_admin ON memberships WITH CHECK(is_market_operator() AND EXISTS(
 SELECT FROM clinic_requests q WHERE q.clinic_id=memberships.clinic_id AND q.status='approved' AND q.applicant=memberships.user_id AND q.reviewed_by=app_user_id()));
CREATE POLICY operator_new_membership ON memberships FOR SELECT TO cliniflow_app USING(is_market_operator() AND EXISTS(
 SELECT FROM clinic_requests q WHERE q.clinic_id=memberships.clinic_id AND q.applicant=memberships.user_id AND q.reviewed_by=app_user_id()));
ALTER POLICY provision_admin_role ON membership_roles WITH CHECK(is_market_operator() AND role='clinic_admin' AND EXISTS(
 SELECT FROM memberships m JOIN clinic_requests q ON q.clinic_id=m.clinic_id AND q.applicant=m.user_id WHERE m.id=membership_roles.membership_id AND q.status='approved' AND q.reviewed_by=app_user_id()));
