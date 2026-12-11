-- docs/migrations/20261211_school_contacts.sql
--
-- School Contacts (Kyle 2026-12-11, Admin Settings, universal): step 1 of the School Partner Program
-- (docs/plans/school_partner_program.md). Every school with an active program, its AD and coaches, so every AD and
-- coach can be emailed an invitation to register their school.
--   1. schools.ad_phone: the AD's phone (NJSIAA member pages list it). Past seasons keep their own copy in
--      {g}_school_season_details like the AD name and email.
--   2. school_program_partners: one row per school program ('M' boys, 'F' girls, 'Y' youth reserved for later):
--      Media Contact on/off (Kyle: "so we know we have that school's data").
--   3. school_contact_sources: where each contact value came from: 'ai' (found by AI, unchecked), 'staff' (sourced
--      by Kyle's team or typed in admin), 'confirmed'. field = ad_name, ad_email, ad_phone, coach_name_M,
--      coach_email_M, coach_name_F, coach_email_F, ...
-- Admin only (service role); RLS on with no policies. Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS ad_phone text;
COMMENT ON COLUMN public.schools.ad_phone IS 'Athletic Director phone';
ALTER TABLE public.boys_school_season_details  ADD COLUMN IF NOT EXISTS ad_phone text;
ALTER TABLE public.girls_school_season_details ADD COLUMN IF NOT EXISTS ad_phone text;

CREATE TABLE IF NOT EXISTS public.school_program_partners (
  school_id      integer     NOT NULL REFERENCES schools(id),
  program        text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  media_contact  boolean     NOT NULL DEFAULT false,
  media_on_at    timestamptz,
  updated_by     text,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, program)
);
ALTER TABLE public.school_program_partners ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_program_partners TO service_role;

CREATE TABLE IF NOT EXISTS public.school_contact_sources (
  school_id   integer     NOT NULL REFERENCES schools(id),
  field       text        NOT NULL,
  source      text        NOT NULL CHECK (source IN ('ai', 'staff', 'confirmed')),
  source_url  text,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, field)
);
ALTER TABLE public.school_contact_sources ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_contact_sources TO service_role;

COMMIT;

-- Verify: 3 ad_phone columns, both tables empty
SELECT (SELECT count(*) FROM information_schema.columns WHERE column_name = 'ad_phone'
          AND table_name IN ('schools', 'boys_school_season_details', 'girls_school_season_details')) AS ad_phone_columns,
       (SELECT count(*) FROM school_program_partners) AS partners,
       (SELECT count(*) FROM school_contact_sources) AS sources;

-- ROLLBACK:
-- DROP TABLE school_program_partners, school_contact_sources;
-- ALTER TABLE schools DROP COLUMN ad_phone;
-- ALTER TABLE boys_school_season_details DROP COLUMN ad_phone; ALTER TABLE girls_school_season_details DROP COLUMN ad_phone;
