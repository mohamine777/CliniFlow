-- A completed consultation has one immutable invoice and one service line.
CREATE TABLE invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 clinic_id uuid NOT NULL REFERENCES clinics,
 appointment_id uuid NOT NULL,
 number text NOT NULL,
 issued_at timestamptz NOT NULL,
 issuer uuid NOT NULL REFERENCES users,
 clinic_name text NOT NULL,
 address text NOT NULL,
 patient_name text NOT NULL,
 ticket text NOT NULL,
 UNIQUE(clinic_id,id), UNIQUE(clinic_id,number), UNIQUE(clinic_id,appointment_id),
 FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE invoice_lines (
 clinic_id uuid NOT NULL,
 invoice_id uuid PRIMARY KEY,
 description jsonb NOT NULL,
 fee integer NOT NULL CHECK(fee>=0),
 discount integer NOT NULL CHECK(discount BETWEEN 0 AND fee),
 discount_reason text,
 CHECK(discount=0 OR nullif(trim(discount_reason),'') IS NOT NULL),
 FOREIGN KEY(clinic_id,invoice_id) REFERENCES invoices(clinic_id,id)
);
CREATE TABLE payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 clinic_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 actor uuid NOT NULL REFERENCES users,
 amount integer NOT NULL CHECK(amount>0),
 method text NOT NULL CHECK(method IN ('cash','card','transfer')),
 recorded_at timestamptz NOT NULL,
 reversal_of uuid UNIQUE,
 reason text,
 CHECK((reversal_of IS NULL AND reason IS NULL) OR
       (reversal_of IS NOT NULL AND reversal_of<>id AND nullif(trim(reason),'') IS NOT NULL)),
 UNIQUE(clinic_id,invoice_id,id),
 FOREIGN KEY(clinic_id,invoice_id) REFERENCES invoices(clinic_id,id),
 FOREIGN KEY(clinic_id,invoice_id,reversal_of) REFERENCES payments(clinic_id,invoice_id,id)
);
CREATE INDEX invoice_date ON invoices(clinic_id,issued_at);
CREATE INDEX payment_date ON payments(clinic_id,recorded_at);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['invoices','invoice_lines','payments'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM cliniflow_app',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO cliniflow_app',t);
  EXECUTE format('CREATE POLICY billing_scope ON %I FOR ALL TO cliniflow_app USING (app_role_context()=''staff'' AND clinic_id=app_clinic_id())',t);
 END LOOP;
END $$;
