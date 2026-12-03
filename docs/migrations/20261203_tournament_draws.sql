-- docs/migrations/20261203_tournament_draws.sql
--
-- In-season tournament draws (Kyle 2026-12-03: "brackets need to seed the bracket and results move the wrestlers along
-- their path"; the Seed Tournaments task, 4 days out). The bracket PDF (FloWrestling) is read into each weight's draw:
-- every bracket line top to bottom, its seed (if seeded), the wrestler and the school. The results CSV is then placed
-- bout by bout on these lines (src/lib/bracketIntake/fit.ts); a bout that doesn't fit goes to review, never saved.
--   line      0-based line on the weight's first-round column (byes are not rows: a missing line is a bye)
--   size      the bracket's lines (8 / 16 / 32 / 64)
--   name_raw / code  as printed on the PDF — admin only, never shown on the site
--   school_id / wrestler_id  matched at seeding (wrestler_id null = no profile yet; made at the first bout)
-- One table per side. Service role only (RLS on, no policies; GRANT here — new tables get no privileges by default).
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.in_season_tournament_draws (
  id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  in_season_tournament_id  uuid    NOT NULL REFERENCES public.in_season_tournaments(id) ON DELETE CASCADE,
  weight                   integer NOT NULL,
  size                     integer NOT NULL,
  line                     integer NOT NULL,
  seed                     integer,
  name_raw                 text    NOT NULL,
  code                     text,
  school_id                integer REFERENCES public.schools(id),
  wrestler_id              uuid    REFERENCES public.wrestlers(id),
  pool                     text    NOT NULL DEFAULT '',
  created_at               timestamptz NOT NULL DEFAULT now(),
  created_by               text,
  UNIQUE (in_season_tournament_id, weight, line)
);
CREATE TABLE IF NOT EXISTS public.in_season_tournament_draws_girls (
  id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  in_season_tournament_id  uuid    NOT NULL REFERENCES public.in_season_tournaments_girls(id) ON DELETE CASCADE,
  weight                   integer NOT NULL,
  size                     integer NOT NULL,
  line                     integer NOT NULL,
  seed                     integer,
  name_raw                 text    NOT NULL,
  code                     text,
  school_id                integer REFERENCES public.schools(id),
  wrestler_id              uuid    REFERENCES public.wrestlers(id),
  pool                     text    NOT NULL DEFAULT '',
  created_at               timestamptz NOT NULL DEFAULT now(),
  created_by               text,
  UNIQUE (in_season_tournament_id, weight, line)
);
CREATE INDEX IF NOT EXISTS in_season_tournament_draws_wrestler_idx ON public.in_season_tournament_draws (wrestler_id);
CREATE INDEX IF NOT EXISTS in_season_tournament_draws_girls_wrestler_idx ON public.in_season_tournament_draws_girls (wrestler_id);

ALTER TABLE public.in_season_tournament_draws ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.in_season_tournament_draws_girls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.in_season_tournament_draws, public.in_season_tournament_draws_girls FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.in_season_tournament_draws, public.in_season_tournament_draws_girls TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.in_season_tournament_draws_id_seq, public.in_season_tournament_draws_girls_id_seq TO service_role;

-- team standings: the tournament's own (pasted, the truth) or our calculation when it posts none (Kyle 2026-12-03)
ALTER TABLE public.in_season_tournament_team_scores ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'official' CHECK (source IN ('official', 'calculated'));

COMMIT;

-- Verify (expect: both true, 0 rows each, team_scores_official = every existing team score row)
SELECT to_regclass('public.in_season_tournament_draws') IS NOT NULL AS boys_table,
       to_regclass('public.in_season_tournament_draws_girls') IS NOT NULL AS girls_table,
       (SELECT count(*) FROM public.in_season_tournament_draws) AS boys_rows,
       (SELECT count(*) FROM public.in_season_tournament_draws_girls) AS girls_rows,
       (SELECT count(*) FROM public.in_season_tournament_team_scores WHERE source = 'official') AS team_scores_official;

-- ROLLBACK: DROP TABLE public.in_season_tournament_draws, public.in_season_tournament_draws_girls;
--           ALTER TABLE public.in_season_tournament_team_scores DROP COLUMN source;
