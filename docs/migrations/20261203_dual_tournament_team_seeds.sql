-- docs/migrations/20261203_dual_tournament_team_seeds.sql
--
-- Dual tournament seeding (Kyle 2026-12-03: "this can just be a ranking thing where i rank the teams"). A dual
-- tournament's teams are ranked 1..N on its tournament page (Seed step, the Seed Tournaments task); its results come in
-- dual by dual through the Dual Result Import. team_seed on the tournament's teams list. Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.in_season_tournament_participants       ADD COLUMN IF NOT EXISTS team_seed integer CHECK (team_seed > 0);
ALTER TABLE public.in_season_tournament_participants_girls ADD COLUMN IF NOT EXISTS team_seed integer CHECK (team_seed > 0);

COMMIT;

-- Verify (expect 0 and 0: nothing ranked yet)
SELECT (SELECT count(*) FROM public.in_season_tournament_participants WHERE team_seed IS NOT NULL) AS boys_ranked,
       (SELECT count(*) FROM public.in_season_tournament_participants_girls WHERE team_seed IS NOT NULL) AS girls_ranked;

-- ROLLBACK: ALTER TABLE public.in_season_tournament_participants DROP COLUMN team_seed;
--           ALTER TABLE public.in_season_tournament_participants_girls DROP COLUMN team_seed;
