-- Migration 0007_user_wilaya.sql
-- Non-destructive additive column storing a user's optional preferred wilaya
-- (canonical Algerian wilaya name validated against packages/contracts/src/wilayas.ts).
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS preferred_wilaya text;
