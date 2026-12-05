-- docs/migrations/20261205_team_ranking_lists.sql
--
-- Team rankings (Kyle 2026-12-05): "rankings is driven off of team wrestler quality which is based on team wrr ...
-- sorted by state, section, group"; team WRR = "the average of the top 14 wrestlers on the team". The Rankings Hub's
-- Team Rankings tab drafts each list from team WRR and Kyle reorders and saves it.
--   One row per saved list: side, season, ranking week (individual_ranking_weeks.id; week 1 = the preseason edition), the list
--   ('State', 'North I' … 'South', 'Group 1' … 'Group 5', 'Non-Public A', 'Non-Public B'), the school order (top 25)
--   and each school's team WRR when saved. The old ranking_* tables only allow state/section/conference/district/region
--   scopes (no groups) and stay with the old tool. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.team_ranking_lists (
  id          bigserial   PRIMARY KEY,
  gender      text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id   integer     NOT NULL,
  week_id     integer     NOT NULL DEFAULT 0,    -- individual_ranking_weeks.id
  list        text        NOT NULL,
  school_ids  integer[]   NOT NULL,              -- rank order, 1 first
  team_wrr    jsonb       NOT NULL DEFAULT '{}', -- { school_id: team WRR } when saved
  saved_by    text,
  saved_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gender, season_id, week_id, list)
);

ALTER TABLE public.team_ranking_lists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_ranking_lists FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_ranking_lists TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.team_ranking_lists_id_seq TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.team_ranking_lists') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.team_ranking_lists) AS saved_lists;

-- ROLLBACK: DROP TABLE public.team_ranking_lists;
