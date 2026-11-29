-- docs/migrations/20261128_season_rosters_prospect_links.sql
--
-- Roster Import (Kyle 2026-11-28): "if wrestlers have an off-season match and a middle school match, i need to be able
-- to mark both as being a match". A roster line can be linked to every hub record that is the same kid:
--   prospect_links  [{ "id": <prospect id>, "pool": "X" | "M" | "F" }, …]   (X = Middle School pool; M / F = Off-Season)
-- prospect_id / prospect_pool (20261128_season_rosters_prospect.sql) keep the first link. Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE boys_season_rosters  ADD COLUMN IF NOT EXISTS prospect_links jsonb NOT NULL DEFAULT '[]';
ALTER TABLE girls_season_rosters ADD COLUMN IF NOT EXISTS prospect_links jsonb NOT NULL DEFAULT '[]';
COMMIT;

-- Verify
SELECT table_name, column_name FROM information_schema.columns
WHERE table_name IN ('boys_season_rosters', 'girls_season_rosters') AND column_name = 'prospect_links' ORDER BY 1;

-- ROLLBACK: ALTER TABLE boys_season_rosters DROP COLUMN prospect_links; ALTER TABLE girls_season_rosters DROP COLUMN prospect_links;
