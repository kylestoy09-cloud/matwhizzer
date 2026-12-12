-- docs/migrations/20261212_school_contacts_social.sql
--
-- School Contacts: "Socials" check per program (Kyle 2026-12-12): "add a check on the school contact list showing
-- that we reached out to a coach on social media since we are struggling to get emails ... this way, we can track
-- whether we reached out via email or via social and know who we reached out to and who we didn't".
--   school_program_partners.social_contacted / social_at / social_by: the program's coach was contacted on social
--   media, when, and by which admin. Kept on the coach's school (a co-op's coach is the co-op's school).
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.school_program_partners
  ADD COLUMN IF NOT EXISTS social_contacted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS social_at        timestamptz,
  ADD COLUMN IF NOT EXISTS social_by        text;
COMMIT;

-- Verify: 3
SELECT count(*) AS new_columns FROM information_schema.columns
 WHERE table_name = 'school_program_partners' AND column_name IN ('social_contacted', 'social_at', 'social_by');

-- ROLLBACK: ALTER TABLE school_program_partners DROP COLUMN social_contacted, DROP COLUMN social_at, DROP COLUMN social_by;
