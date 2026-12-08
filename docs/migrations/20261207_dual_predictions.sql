-- docs/migrations/20261207_dual_predictions.sql
--
-- Dual predictions (Kyle 2026-12-07). Each imported dual gets two frozen predictions, made with what was known going
-- into the meet day:
--   lineup       "our lineups": the Whiz lineup game. From 106 up, the team sending first alternates (home sends first
--                at the first weight, away at the next, …); the sending team puts out its best man left for the weight,
--                the other team matches with whoever of its men left (at that weight, or moving up from the one below)
--                scores best against him. Each bout is projected and scored (pin 6, tech 5, major 4, decision 3; an
--                open weight is a 6-point forfeit), giving a projected team score.
--   actual_pred  the projection for the matchups that actually happened, scored the same way.
-- What actually happened is read from the dual itself (never stored here), so a corrected result needs nothing.
-- Written by src/lib/dualPredictions.ts (at import, and at each WRR rebuild for any dual still missing one); read by the
-- Dual Predictions tab (WRR Formula page) and the Snap Shot's daily page. Service role only.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS dual_predictions (
  id                  bigserial   PRIMARY KEY,
  gender              text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id           integer     NOT NULL REFERENCES seasons(id),
  dual_meet_id        uuid        NOT NULL,          -- dual_meets.id (boys) / dual_meets_girls.id (girls)
  match_date          date        NOT NULL,
  home_school_id      integer,
  away_school_id      integer,
  settings_id         integer,                       -- projection_settings version used
  lineup              jsonb,                         -- [{ weight, home: {id,name,wrr}|null, away: …, first: 'home'|'away', winner, kind, pts }]
  lineup_home         numeric,
  lineup_away         numeric,
  lineup_note         text,                          -- why there is no lineup game (a team with no roster)
  actual_pred         jsonb,                         -- [{ bout_id, weight, home_id, away_id, winner, kind, pts }]
  actual_pred_home    numeric,
  actual_pred_away    numeric,
  recorded_how        text        NOT NULL DEFAULT 'import' CHECK (recorded_how IN ('import', 'rebuild', 'backfill')),
  recorded_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gender, dual_meet_id)
);
CREATE INDEX IF NOT EXISTS dual_predictions_day_idx ON dual_predictions (gender, match_date);
ALTER TABLE dual_predictions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON dual_predictions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE dual_predictions_id_seq TO service_role;

COMMIT;

-- Verify: the table exists and is empty
SELECT count(*) AS dual_prediction_rows FROM dual_predictions;
