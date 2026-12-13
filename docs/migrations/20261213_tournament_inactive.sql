-- docs/migrations/20261213_tournament_inactive.sql
--
-- A tournament marked inactive for its season (Kyle 2026-12-13: "i need a way to mark a tournament inactive when it
-- was already set up ... a check to mark inactive for this season with a confirm once checked"). The season's record
-- stays (its teams, settings, director); while inactive_at is set it is off the public tournament list and schedule,
-- and its schedule event is hidden so no Seed / Results task is made for it. Unchecking puts it back.
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.in_season_tournaments       ADD COLUMN IF NOT EXISTS inactive_at timestamptz, ADD COLUMN IF NOT EXISTS inactive_by text;
ALTER TABLE public.in_season_tournaments_girls ADD COLUMN IF NOT EXISTS inactive_at timestamptz, ADD COLUMN IF NOT EXISTS inactive_by text;

COMMIT;

-- Verify: 0, 0
SELECT (SELECT count(*) FROM in_season_tournaments WHERE inactive_at IS NOT NULL) AS boys_inactive,
       (SELECT count(*) FROM in_season_tournaments_girls WHERE inactive_at IS NOT NULL) AS girls_inactive;
