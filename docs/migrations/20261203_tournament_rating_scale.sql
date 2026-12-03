-- docs/migrations/20261203_tournament_rating_scale.sql
--
-- The tournament rating scale (Kyle 2026-12-03: "set a scale to automatically rate tournaments ... in-state will be based
-- on expected attendance ... be able to change, set the new tournaments according to the scale, raise any red flags").
-- One row per side: the cutoffs on expected returning state qualifiers (last season's state qualifiers on its teams'
-- rosters) where each point value starts. Starting values fit to Kyle's 2025-26 in-state ratings measured the same way
-- (each team's returning state qualifiers that season): 40 of 62 exact, one two steps off — 1 below 4 · 5 from 4 ·
-- 10 from 11 · 15 from 31 · 20 from 96 (no in-state 20 last season; Sam Cali, a 15, expected 94). Out-of-state
-- tournaments are rated by hand (locked). Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tournament_rating_scale (
  gender      text        PRIMARY KEY CHECK (gender IN ('M', 'F')),
  cutoffs     jsonb       NOT NULL,   -- {"5": 4, "10": 11, "15": 31, "20": 96}: the expected state qualifiers each value starts at
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);
INSERT INTO public.tournament_rating_scale (gender, cutoffs, updated_by) VALUES
  ('M', '{"5": 4, "10": 11, "15": 31, "20": 96}', 'fit to 2025-26 ratings'),
  ('F', '{"5": 4, "10": 11, "15": 31, "20": 96}', 'starting copy of the boys scale')
ON CONFLICT (gender) DO NOTHING;

ALTER TABLE public.tournament_rating_scale ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tournament_rating_scale FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tournament_rating_scale TO service_role;

COMMIT;

-- Verify (expect 2 rows)
SELECT gender, cutoffs FROM public.tournament_rating_scale ORDER BY gender;

-- ROLLBACK: DROP TABLE public.tournament_rating_scale;
