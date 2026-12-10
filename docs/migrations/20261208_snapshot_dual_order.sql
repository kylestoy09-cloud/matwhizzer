-- docs/migrations/20261208_snapshot_dual_order.sql
--
-- My Top Duals (Kyle 2026-12-08: "let me rank what i feel were the highest rated matches"): Kyle's own order of a day's
-- duals, one row per side and match day. The Snap Shot page and the 7 Things Daily Report (one tool) both show it under
-- Team Upsets, next to the Highest-Rated Duals computed from team WRR. dual_ids = dual_meets.id (boys) /
-- dual_meets_girls.id (girls), best first; a dual not in the list shows after them in the computed order.
-- Written and read by /api/admin/snapshot-dual-order. Service role only.
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS snapshot_dual_order (
  gender      text        NOT NULL CHECK (gender IN ('M', 'F')),
  match_date  date        NOT NULL,
  dual_ids    jsonb       NOT NULL DEFAULT '[]'::jsonb,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, match_date)
);
ALTER TABLE snapshot_dual_order ENABLE ROW LEVEL SECURITY;
GRANT ALL ON snapshot_dual_order TO service_role;

COMMIT;

-- Verify: the table exists and is empty
SELECT count(*) AS snapshot_dual_order_rows FROM snapshot_dual_order;
