-- docs/migrations/20261129_history_split_review.sql
--
-- History careers split by a spelling (Kyle 2026-11-29: Jordan Burroughs showed 0 state titles; NJWH prints his 2006
-- title as "Jordon", so the 11/17 history profile import made a second profile for it). The admin review
-- (/admin/boys/history-splits, src/lib/historySplits.ts) lists every pair of profiles at one school with names a letter
-- apart, judged from the two careers; Kyle merges a pair or marks it two wrestlers. One row per decided pair:
--   key       "<kept wrestler id>|<other wrestler id>" as the review lists it
--   decision  'merge' (the other profile's finishes moved onto the kept one, the other deleted) | 'two' (two wrestlers)
--   kept_name the name the kept profile carries after a merge
--   backup    the deleted profile and the moved rows, as they were (the record of the merge)
-- Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS history_split_review (
  key         text PRIMARY KEY,
  gender      text NOT NULL CHECK (gender IN ('M', 'F')),
  decision    text NOT NULL CHECK (decision IN ('merge', 'two')),
  kept_id     uuid,
  dropped_id  uuid,
  kept_name   text,
  backup      jsonb,
  decided_by  text,
  decided_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE history_split_review ENABLE ROW LEVEL SECURITY;
GRANT ALL ON history_split_review TO service_role;

COMMIT;

SELECT count(*) AS rows FROM history_split_review;
