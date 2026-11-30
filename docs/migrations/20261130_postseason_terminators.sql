-- docs/migrations/20261130_postseason_terminators.sql
--
-- Terminator awards stored once (Kyle 2026-11-30: "is there any way to do this nightly and have everything link once so
-- that it doesn't need to calculate so often?"). The Terminator is a district / region / state's fastest total mat time
-- (district_mat_time, region_mat_time, girls_region_mat_time, state_mat_time). Every wrestler profile used to run the
-- whole function for each postseason the wrestler entered to see if he was #1: 230,842 district runs alone in the
-- health check. Now each event's winner is stored here (src/lib/terminators.ts): every season once, then the current
-- season by the nightly leaderboard job. A profile reads its own rows.
--   level   'district' | 'region' | 'state'; num = district / region number, 0 for the state
-- Service role writes; the site reads (anon select). Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS postseason_terminators (
  gender        char(1)  NOT NULL CHECK (gender IN ('M', 'F')),
  season_id     smallint NOT NULL,
  level         text     NOT NULL CHECK (level IN ('district', 'region', 'state')),
  num           integer  NOT NULL DEFAULT 0,
  wrestler_id   uuid     NOT NULL REFERENCES wrestlers(id) ON DELETE CASCADE,
  total_seconds integer,
  refreshed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, season_id, level, num)
);
CREATE INDEX IF NOT EXISTS postseason_terminators_wrestler_idx ON postseason_terminators (wrestler_id);
ALTER TABLE postseason_terminators ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS postseason_terminators_read ON postseason_terminators;
CREATE POLICY postseason_terminators_read ON postseason_terminators FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON postseason_terminators TO anon, authenticated;
GRANT ALL ON postseason_terminators TO service_role;

COMMIT;

SELECT count(*) AS rows FROM postseason_terminators;
