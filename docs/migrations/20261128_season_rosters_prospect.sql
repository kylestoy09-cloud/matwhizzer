-- docs/migrations/20261128_season_rosters_prospect.sql
--
-- Roster Import (Kyle 2026-11-28): a new name on this season's Track roster that's a kid from the Middle School or
-- Off-Season Hub ("are we checking the freshman against … middle school tournaments or high school off season
-- tournaments?") is linked to that prospect when Kyle confirms it, so the kid's hub results follow him to his high school
-- profile when his first varsity bout creates it.
--   prospect_id    the hub prospect ({pool}_prospects.id)
--   prospect_pool  which list: X = the Middle School pool (mixed_prospects), M / F = the side's Off-Season list
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE boys_season_rosters  ADD COLUMN IF NOT EXISTS prospect_id bigint, ADD COLUMN IF NOT EXISTS prospect_pool text CHECK (prospect_pool IN ('M', 'F', 'X'));
ALTER TABLE girls_season_rosters ADD COLUMN IF NOT EXISTS prospect_id bigint, ADD COLUMN IF NOT EXISTS prospect_pool text CHECK (prospect_pool IN ('M', 'F', 'X'));
COMMIT;

-- Verify: both columns on both tables
SELECT table_name, column_name FROM information_schema.columns
WHERE table_name IN ('boys_season_rosters', 'girls_season_rosters') AND column_name IN ('prospect_id', 'prospect_pool') ORDER BY 1, 2;

-- ROLLBACK: ALTER TABLE boys_season_rosters DROP COLUMN prospect_id, DROP COLUMN prospect_pool;
--           ALTER TABLE girls_season_rosters DROP COLUMN prospect_id, DROP COLUMN prospect_pool;
