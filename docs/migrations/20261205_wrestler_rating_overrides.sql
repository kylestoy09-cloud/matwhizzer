-- docs/migrations/20261205_wrestler_rating_overrides.sql
--
-- Kyle's own postseason / tournament points for a wrestler (Kyle 2026-12-05: "Anthony Jackson got hurt last year and it
-- killed his post season score even though he was on the podium the year before ... I need to be able to edit a guy's
-- tournament or post season score as I see fit"). Set on the Rankings Hub's Whizzer Resume Rating tab. Every ratings
-- run uses a set value in place of the calculated part (postseason 0–50, tournament 0–20) until Kyle clears it; null
-- = use the calculation. One row per wrestler per season. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.wrestler_rating_overrides (
  wrestler_id  uuid        NOT NULL REFERENCES public.wrestlers(id) ON DELETE CASCADE,
  season       text        NOT NULL,                 -- seasons.year_label, e.g. the season in progress
  gender       text        NOT NULL CHECK (gender IN ('M', 'F')),
  postseason   numeric     CHECK (postseason IS NULL OR (postseason >= 0 AND postseason <= 50)),
  tournament   numeric     CHECK (tournament IS NULL OR (tournament >= 0 AND tournament <= 20)),
  note         text,
  set_by       text,
  set_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (wrestler_id, season)
);

ALTER TABLE public.wrestler_rating_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wrestler_rating_overrides FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wrestler_rating_overrides TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.wrestler_rating_overrides') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.wrestler_rating_overrides) AS overrides;

-- ROLLBACK: DROP TABLE public.wrestler_rating_overrides;
