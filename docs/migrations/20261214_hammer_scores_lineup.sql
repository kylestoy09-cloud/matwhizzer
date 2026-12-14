-- docs/migrations/20261214_hammer_scores_lineup.sql
--
-- One wrestler a school at a weight (Kyle 2026-12-14): the rating job places a team's second wrestler at a weight
-- (src/lib/lineupPlace.ts) and keeps a note of what it did with each one:
--   { "natural": "120", "move": "down 1", "team_rank": 2, "behind": "<wrestler id>" }   moved from 120 to 113
--   { "natural": "120", "b_team": true, "alert": true, "team_rank": 9, "behind": "…" }  B team, but one of the team's top 14
-- NULL = at his own weight. The Whiz Rank board reads it for the "moved" tag and the top-14 B-team alert.
-- Until this runs, the job still moves the weights; it just can't save the notes (no tag, no alert).
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.wrestler_hammer_scores ADD COLUMN IF NOT EXISTS lineup jsonb;
COMMIT;

-- Verify (expect 1)
SELECT count(*) AS lineup_column FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'wrestler_hammer_scores' AND column_name = 'lineup';
