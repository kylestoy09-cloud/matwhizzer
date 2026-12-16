-- 2026-12-15  A girl's own school on a team of several schools (Kyle: Greater Egg Harbor Regional Girls Wrestling is one
-- team — Absegami, Cedar Creek, Oakcrest, plus one girl from ACIT — "they are the team for every team related thing.
-- individuals just rep their school").
--   girls_wrestler_home_schools   one row per girl and season: the school she represents as an individual. Her real
--                                 school for the season stays the team (roster, bouts, duals, standings). school_id is
--                                 the school on file (its page lists her); a school that isn't on file (ACIT) has only a
--                                 name and a logo. No row = her school is her team, as for everyone else.
-- Which schools are part of the team is school_coops (already there). Server key only. Run in the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS public.girls_wrestler_home_schools (
  season_id   integer NOT NULL REFERENCES public.seasons(id) ON UPDATE CASCADE,
  wrestler_id uuid    NOT NULL REFERENCES public.wrestlers(id),
  school_id   integer REFERENCES public.schools(id),   -- null: a school with no page here
  name        text    NOT NULL,                        -- the school's name as shown
  logo_url    text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  PRIMARY KEY (season_id, wrestler_id)
);
CREATE INDEX IF NOT EXISTS girls_wrestler_home_schools_school_idx ON public.girls_wrestler_home_schools (season_id, school_id);
ALTER TABLE public.girls_wrestler_home_schools ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.girls_wrestler_home_schools TO service_role;

-- verify: expect 1
SELECT count(*) AS home_schools_table FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'girls_wrestler_home_schools';

-- ROLLBACK: DROP TABLE public.girls_wrestler_home_schools;
