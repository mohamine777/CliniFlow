-- A self-reported phone is a password login alias, never proof for recovery.
ALTER TABLE users ADD COLUMN login_mobile text CHECK (login_mobile ~ '^\+213[567][0-9]{8}$');
CREATE UNIQUE INDEX users_mobile_alias_unique ON users ((COALESCE(verified_mobile,login_mobile)))
 WHERE COALESCE(verified_mobile,login_mobile) IS NOT NULL;
