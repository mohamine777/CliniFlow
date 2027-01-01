INSERT INTO specialties(code,label_ar,label_fr,label_en) VALUES
  ('general_medicine','الطب العام','Médecine générale','General practice'),
  ('pediatrics','طب الأطفال','Pédiatrie','Pediatrics'),
  ('gynecology','أمراض النساء والتوليد','Gynécologie et obstétrique','Obstetrics and gynecology'),
  ('dermatology','الأمراض الجلدية','Dermatologie','Dermatology'),
  ('ophthalmology','طب العيون','Ophtalmologie','Ophthalmology'),
  ('ent','الأنف والأذن والحنجرة','ORL','Ear, nose and throat'),
  ('orthopedics','جراحة العظام والرضوض','Orthopédie et traumatologie','Orthopedics and trauma'),
  ('family_medicine','طب الأسرة','Médecine de famille','Family medicine'),
  ('internal_medicine','الطب الداخلي','Médecine interne','Internal medicine'),
  ('endocrinology','الغدد الصماء والسكري','Endocrinologie et diabétologie','Endocrinology and diabetes'),
  ('gastroenterology','الجهاز الهضمي والكبد','Gastro-entérologie et hépatologie','Gastroenterology and hepatology'),
  ('pulmonology','الأمراض الصدرية والتنفسية','Pneumologie','Pulmonology'),
  ('allergology','أمراض الحساسية','Allergologie','Allergy medicine'),
  ('neurology','طب الأعصاب','Neurologie','Neurology'),
  ('psychiatry','الطب النفسي','Psychiatrie','Psychiatry'),
  ('child_psychiatry','الطب النفسي للأطفال والمراهقين','Pédopsychiatrie','Child and adolescent psychiatry'),
  ('urology','جراحة المسالك البولية','Urologie','Urology'),
  ('nephrology','أمراض الكلى','Néphrologie','Nephrology'),
  ('rheumatology','أمراض المفاصل والروماتيزم','Rhumatologie','Rheumatology'),
  ('oncology','طب الأورام','Oncologie médicale','Medical oncology'),
  ('hematology','أمراض الدم','Hématologie','Hematology'),
  ('infectious_diseases','الأمراض المعدية','Maladies infectieuses','Infectious diseases'),
  ('geriatrics','طب الشيخوخة','Gériatrie','Geriatrics'),
  ('neonatology','طب حديثي الولادة','Néonatologie','Neonatology'),
  ('pediatric_cardiology','قلب الأطفال','Cardiologie pédiatrique','Pediatric cardiology'),
  ('pediatric_neurology','أعصاب الأطفال','Neuropédiatrie','Pediatric neurology'),
  ('fertility','طب الإنجاب والعقم','Médecine de la reproduction et fertilité','Reproductive medicine and fertility'),
  ('nutrition','التغذية السريرية','Nutrition clinique','Clinical nutrition'),
  ('sports_medicine','الطب الرياضي','Médecine du sport','Sports medicine'),
  ('occupational_medicine','طب العمل','Médecine du travail','Occupational medicine'),
  ('rehabilitation','الطب الفيزيائي وإعادة التأهيل','Médecine physique et réadaptation','Physical medicine and rehabilitation'),
  ('pain_medicine','طب الألم','Médecine de la douleur','Pain medicine'),
  ('sleep_medicine','طب النوم','Médecine du sommeil','Sleep medicine'),
  ('general_surgery','الجراحة العامة','Chirurgie générale','General surgery'),
  ('pediatric_surgery','جراحة الأطفال','Chirurgie pédiatrique','Pediatric surgery'),
  ('neurosurgery','جراحة الأعصاب','Neurochirurgie','Neurosurgery'),
  ('vascular_surgery','جراحة الأوعية الدموية','Chirurgie vasculaire','Vascular surgery'),
  ('cardiac_surgery','جراحة القلب','Chirurgie cardiaque','Cardiac surgery'),
  ('thoracic_surgery','جراحة الصدر','Chirurgie thoracique','Thoracic surgery'),
  ('digestive_surgery','جراحة الجهاز الهضمي','Chirurgie digestive','Digestive surgery'),
  ('plastic_surgery','الجراحة التجميلية والترميمية','Chirurgie plastique et reconstructrice','Plastic and reconstructive surgery'),
  ('maxillofacial_surgery','جراحة الوجه والفكين','Chirurgie maxillo-faciale','Maxillofacial surgery'),
  ('orthodontics','تقويم الأسنان','Orthodontie','Orthodontics'),
  ('pediatric_dentistry','طب أسنان الأطفال','Odontologie pédiatrique','Pediatric dentistry'),
  ('periodontics','أمراض اللثة','Parodontologie','Periodontics'),
  ('oral_surgery','جراحة الفم','Chirurgie orale','Oral surgery'),
  ('radiology','الأشعة والتصوير الطبي','Radiologie et imagerie médicale','Radiology and medical imaging'),
  ('anesthesiology','التخدير والإنعاش','Anesthésie et réanimation','Anesthesiology and intensive care')
ON CONFLICT (code) DO NOTHING;

-- Fail closed if the migration owner cannot check all linked clinics.
CREATE FUNCTION public.manage_secretary_account(target_member uuid, expected_name text,
  new_name text, new_email text, new_hash text, remove_account boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE
  actor uuid := public.app_user_id();
  site uuid := public.app_clinic_id();
  subject uuid;
BEGIN
  IF public.app_role_context()<>'staff' OR actor IS NULL OR site IS NULL THEN RETURN false; END IF;
  PERFORM 1 FROM public.memberships m JOIN public.membership_roles r ON r.membership_id=m.id
    WHERE m.clinic_id=site AND m.user_id=actor AND m.status='active' AND r.role='clinic_admin'
    FOR SHARE OF m,r;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT u.id INTO subject FROM public.users u JOIN public.memberships m ON u.id=m.user_id
    WHERE m.id=target_member AND m.clinic_id=site AND u.id<>actor AND u.display_name=expected_name
      AND EXISTS(SELECT FROM public.membership_roles WHERE membership_id=m.id AND role='secretary')
    FOR UPDATE OF u,m;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS(SELECT FROM public.memberships WHERE user_id=subject AND id<>target_member)
     OR EXISTS(SELECT FROM public.membership_roles WHERE membership_id=target_member AND role<>'secretary')
     OR EXISTS(SELECT FROM public.patient_links WHERE user_id=subject)
     OR EXISTS(SELECT FROM public.platform_operators WHERE user_id=subject)
     OR EXISTS(SELECT FROM public.practitioners WHERE user_id=subject)
  THEN RETURN false; END IF;
  DELETE FROM public.sessions WHERE user_id=subject;
  DELETE FROM public.auth_challenges WHERE user_id=subject;
  IF NOT remove_account THEN
    UPDATE public.users SET display_name=new_name,verified_identifier=COALESCE(new_email,verified_identifier),
      contact_verified_at=CASE WHEN new_email IS NULL OR new_email=verified_identifier THEN contact_verified_at END,
      verification_channel=CASE WHEN new_email IS NULL OR new_email=verified_identifier THEN verification_channel END
    WHERE id=subject;
    IF new_hash IS NOT NULL THEN
      UPDATE public.credentials SET password_hash=new_hash,updated_at=now() WHERE user_id=subject;
      IF NOT FOUND THEN RAISE EXCEPTION 'Missing account credentials'; END IF;
    END IF;
    RETURN true;
  END IF;
  DELETE FROM public.membership_roles WHERE membership_id=target_member AND role='secretary';
  DELETE FROM public.memberships WHERE id=target_member;
  DELETE FROM public.credentials WHERE user_id=subject;
  DELETE FROM public.request_keys WHERE actor_user_id=subject;
  UPDATE public.activation_invites SET revoked_at=now()
    WHERE issuer=subject AND consumed_at IS NULL AND revoked_at IS NULL;
  UPDATE public.audit_events SET archived_actor_id=subject,actor_user_id=NULL WHERE actor_user_id=subject;
  BEGIN
    DELETE FROM public.users WHERE id=subject;
  EXCEPTION WHEN foreign_key_violation THEN
    -- Keep an anonymous reference for historical bookings and check-ins.
    UPDATE public.users SET verified_identifier='deleted:'||subject::text,display_name='Archived',
      status='suspended',preferred_wilaya=NULL,login_mobile=NULL,verified_mobile=NULL,
      contact_verified_at=NULL,verification_channel=NULL WHERE id=subject;
  END;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.manage_secretary_account(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_secretary_account(uuid,text,text,text,text,boolean) TO cliniflow_app;
