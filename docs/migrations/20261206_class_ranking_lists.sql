-- docs/migrations/20261206_class_ranking_lists.sql
--
-- Class rankings (Kyle 2026-12-06: "let's fix this - I wanna do this by section and state"): the preseason lists by grade
-- (Fr / So / Jr / Sr), for the State and each section, pound-for-pound (weight 0) and each weight, top 7. The Rankings
-- Hub's Classes tab starts each from WRR and Kyle reorders and saves it here. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.class_ranking_lists (
  id            bigserial   PRIMARY KEY,
  gender        text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id     integer     NOT NULL,
  grade         text        NOT NULL CHECK (grade IN ('Fr', 'So', 'Jr', 'Sr')),
  scope         text        NOT NULL,              -- 'State' or a section
  weight        integer     NOT NULL DEFAULT 0,    -- 0 = pound-for-pound
  wrestler_ids  uuid[]      NOT NULL,              -- rank order, 1 first
  saved_by      text,
  saved_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gender, season_id, grade, scope, weight)
);

ALTER TABLE public.class_ranking_lists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_ranking_lists FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_ranking_lists TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.class_ranking_lists_id_seq TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.class_ranking_lists') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.class_ranking_lists) AS saved_lists;

-- ROLLBACK: DROP TABLE public.class_ranking_lists;
