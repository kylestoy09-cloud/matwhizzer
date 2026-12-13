-- docs/migrations/20261213_tournament_completed.sql
--
-- A tournament marked complete (Kyle 2026-12-13: "add a complete tournament button on the tournament overview page as
-- well as the tournament hub list. then let me sort past by complete or incomplete"). Set by hand when everything for
-- the tournament is in; nothing public reads it. Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.in_season_tournaments       ADD COLUMN IF NOT EXISTS completed_at timestamptz, ADD COLUMN IF NOT EXISTS completed_by text;
ALTER TABLE public.in_season_tournaments_girls ADD COLUMN IF NOT EXISTS completed_at timestamptz, ADD COLUMN IF NOT EXISTS completed_by text;

COMMIT;

-- Verify: 0, 0
SELECT (SELECT count(*) FROM in_season_tournaments WHERE completed_at IS NOT NULL) AS boys_complete,
       (SELECT count(*) FROM in_season_tournaments_girls WHERE completed_at IS NOT NULL) AS girls_complete;
