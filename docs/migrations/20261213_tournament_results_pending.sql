-- docs/migrations/20261213_tournament_results_pending.sql
--
-- Tournament results held until the bracket is confirmed (Kyle 2026-12-13: "hold back everything until i confirm the
-- bracket"). The Results step's CSV no longer writes bouts, placements or profiles: the placed bouts wait here, one
-- row per tournament, and are shown on the Hub tournament's Bracket tab. Confirm there writes them to the live tables
-- (the same save as before) and removes the row; Discard removes the row. Nothing public reads this table.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tournament_results_pending (
  gender                    text        NOT NULL CHECK (gender IN ('M', 'F')),
  in_season_tournament_id   uuid        NOT NULL,
  bouts                     jsonb       NOT NULL,
  file_name                 text,
  saved_by                  text,
  saved_at                  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, in_season_tournament_id)
);

ALTER TABLE public.tournament_results_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tournament_results_pending FROM anon, authenticated;
GRANT ALL ON public.tournament_results_pending TO service_role;

COMMIT;

-- Verify: 0
SELECT count(*) AS waiting FROM public.tournament_results_pending;
