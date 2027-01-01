-- Fictional Algerian names for the original local fixtures only.
-- Both UUID and exact old value must match. No changes to login identifiers,
-- patient links, clinic slugs, billing snapshots or clinical documents.

UPDATE users AS dst SET display_name = src.new_name
FROM (VALUES
  ('10000000-0000-4000-8000-000000000001', 'Admin Demo Atlas', 'Nabil Mansouri'),
  ('10000000-0000-4000-8000-000000000002', 'Admin Demo Horizon', 'Salima Boudiaf'),
  ('10000000-0000-4000-8000-000000000003', 'Réception Atlas', 'Imane Haddad'),
  ('10000000-0000-4000-8000-000000000004', 'Dr. Demo Mansour (Cardio)', 'Dr Amine Bensalem'),
  ('10000000-0000-4000-8000-000000000005', 'Dr. Demo Benali (Dental)', 'Dr Yasmine Belkacem'),
  ('10000000-0000-4000-8000-000000000006', 'Patient Synthétique 1', 'Mehdi Benyoucef'),
  ('10000000-0000-4000-8000-000000000007', 'Patient Synthétique 2', 'Lina Aït Saïd'),
  ('10000000-0000-4000-8000-000000000008', 'Platform Operator Demo', 'Riad Amrani'),
  ('10000000-0000-4000-8000-000000000009', 'Existing Demo Visitor 1', 'Karim Bouziane'),
  ('10000000-0000-4000-8000-000000000010', 'Existing Demo Visitor 2', 'Nadia Cherif')
) AS src(id,old_name,new_name)
WHERE dst.id=src.id::uuid AND dst.display_name=src.old_name;

UPDATE clinics AS dst SET name = src.new_name
FROM (VALUES
  ('20000000-0000-4000-8000-000000000001', 'Clinique Démo Atlas', 'Clinique Atlas Santé'),
  ('20000000-0000-4000-8000-000000000002', 'Clinique Démo Horizon', 'Clinique El Bahia')
) AS src(id,old_name,new_name)
WHERE dst.id=src.id::uuid AND dst.name=src.old_name;

UPDATE practitioners AS dst SET display_name = src.new_name
FROM (VALUES
  ('30000000-0000-4000-8000-000000000001', 'Dr. Demo Mansour', 'Dr Amine Bensalem'),
  ('30000000-0000-4000-8000-000000000002', 'Dr. Demo Benali', 'Dr Yasmine Belkacem')
) AS src(id,old_name,new_name)
WHERE dst.id=src.id::uuid AND dst.display_name=src.old_name;

UPDATE patients AS dst SET full_name = src.new_name
FROM (VALUES
  ('40000000-0000-4000-8000-000000000001', 'Synthetic Visitor 1', 'Karim Bouziane'),
  ('40000000-0000-4000-8000-000000000002', 'Synthetic Visitor 2', 'Nadia Cherif'),
  ('40000000-0000-4000-8000-000000000003', 'Patient Demo One', 'Mehdi Benyoucef'),
  ('40000000-0000-4000-8000-000000000004', 'Patient Demo Two', 'Lina Aït Saïd'),
  ('40000000-0000-4000-8000-000000000005', 'Private Clinic B Patient', 'Samira Khelifi')
) AS src(id,old_name,new_name)
WHERE dst.id=src.id::uuid AND dst.full_name=src.old_name;
