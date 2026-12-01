-- docs/migrations/20261130_wrestler_name_history_surname_only.sql
--
-- Kyle 2026-11-30: "let's get rid of ? names". 40 NJ Wrestling History profiles (1939–1996) carry first name "?" because
-- NJWH printed only a surname, and wrestlers_name_present (20261105_wrestler_name_checks.sql) requires a first name.
-- The rule stays for every profile, with one exception: an NJWH history profile (origin 'history') may have a blank
-- first name — its last name is still required. Then scripts/clear_question_first_names_20261130.mts clears the "?"s.
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE wrestlers DROP CONSTRAINT IF EXISTS wrestlers_name_present;
ALTER TABLE wrestlers ADD CONSTRAINT wrestlers_name_present CHECK (
  (btrim(first_name) <> '' AND (btrim(coalesce(last_name, '')) <> '' OR first_name = 'Unknown'))
  OR (origin = 'history' AND btrim(first_name) = '' AND btrim(coalesce(last_name, '')) <> '')
);

COMMIT;

-- Verify: the constraint's new definition
SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'wrestlers_name_present';

-- Reverse (after putting the "?"s back from docs/migrations/backups/20261130_question_first_names.json):
-- ALTER TABLE wrestlers DROP CONSTRAINT wrestlers_name_present;
-- ALTER TABLE wrestlers ADD CONSTRAINT wrestlers_name_present
--   CHECK (btrim(first_name) <> '' AND (btrim(coalesce(last_name, '')) <> '' OR first_name = 'Unknown'));
