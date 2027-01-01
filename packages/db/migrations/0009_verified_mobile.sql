ALTER TABLE users ADD COLUMN verified_mobile text UNIQUE CHECK (verified_mobile ~ '^\+213[567][0-9]{8}$');
-- Include earlier phone-only signups in the same uniqueness constraint.
UPDATE users SET verified_mobile=verified_identifier
 WHERE contact_verified_at IS NOT NULL AND verified_identifier ~ '^\+213[567][0-9]{8}$';
