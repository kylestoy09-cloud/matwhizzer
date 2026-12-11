-- 2026-12-11 — Partner schools.
-- Kyle: "If a school creates a log in - mark them a partner school - i'll also mark schools as partner if we receive
-- their match data via email". Per program (boys and girls are separate), on school_program_partners:
--   partner        the program is a Mat Whizzer partner
--   partner_since  when it became one
--   partner_via    'login' (a coach of the program signed in to the coach area: marked automatically, with
--                  whizzer_account) or 'email' (Kyle checked it on School Contacts: match data came by email)
-- A co-op's partner row is the co-op's school (the one whose coach it is). Run in the Supabase SQL editor.

ALTER TABLE public.school_program_partners
  ADD COLUMN IF NOT EXISTS partner       boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS partner_since timestamptz,
  ADD COLUMN IF NOT EXISTS partner_via   text CHECK (partner_via IN ('login', 'email'));

-- verify: expect 3, 0
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'school_program_partners' AND column_name IN ('partner', 'partner_since', 'partner_via')) AS partner_columns,
       (SELECT count(*) FROM public.school_program_partners WHERE partner) AS partners;

-- ROLLBACK: ALTER TABLE school_program_partners DROP COLUMN partner, DROP COLUMN partner_since, DROP COLUMN partner_via;
