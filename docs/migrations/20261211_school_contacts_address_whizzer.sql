-- docs/migrations/20261211_school_contacts_address_whizzer.sql
--
-- School Contacts as a spreadsheet (Kyle 2026-12-11): "address should get 3 columns, street address, town, zip" and a
-- "whizzer account" column per program "to mark that school has a whizzer account".
--   1. schools.addr_street / addr_town / addr_zip: the mailing address in three parts. schools.address stays the full
--      line every other reader uses; School Contacts rewrites it from the three parts on every edit
--      ("street, town, NJ zip"). schools.town (the town the site shows) is not touched.
--   2. school_program_partners.whizzer_account: the program has a Mat Whizzer school account (marked by hand until
--      school sign-up exists, then set by it).
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS addr_street text,
  ADD COLUMN IF NOT EXISTS addr_town   text,
  ADD COLUMN IF NOT EXISTS addr_zip    text;
ALTER TABLE public.school_program_partners
  ADD COLUMN IF NOT EXISTS whizzer_account boolean NOT NULL DEFAULT false;
COMMIT;

-- Verify: 4
SELECT count(*) AS new_columns FROM information_schema.columns
 WHERE (table_name = 'schools' AND column_name IN ('addr_street', 'addr_town', 'addr_zip'))
    OR (table_name = 'school_program_partners' AND column_name = 'whizzer_account');

-- ROLLBACK: ALTER TABLE schools DROP COLUMN addr_street, DROP COLUMN addr_town, DROP COLUMN addr_zip;
--           ALTER TABLE school_program_partners DROP COLUMN whizzer_account;
