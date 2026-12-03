-- docs/migrations/20261203_tournament_memorials_live.sql
--
-- Memorial write-ups go live one at a time (Kyle 2026-12-03: "put all the summaries there and give me a go live button
-- for that tab so i can review each, edit or change and then push live"). The Tournament Hub's Memorials tab sets it;
-- the public tournament page shows the memorial section only when live (and marked a memorial, with a write-up or photo).
--   live     shown on the site
--   live_at / live_by  when and who pushed it
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE boys_tournament_memorials  ADD COLUMN IF NOT EXISTS live boolean NOT NULL DEFAULT false;
ALTER TABLE boys_tournament_memorials  ADD COLUMN IF NOT EXISTS live_at timestamptz;
ALTER TABLE boys_tournament_memorials  ADD COLUMN IF NOT EXISTS live_by text;
ALTER TABLE girls_tournament_memorials ADD COLUMN IF NOT EXISTS live boolean NOT NULL DEFAULT false;
ALTER TABLE girls_tournament_memorials ADD COLUMN IF NOT EXISTS live_at timestamptz;
ALTER TABLE girls_tournament_memorials ADD COLUMN IF NOT EXISTS live_by text;

COMMIT;

-- Verify (expect: boys_live 0, girls_live 0 — nothing is live until pushed from the Hub)
SELECT (SELECT count(*) FILTER (WHERE live) FROM boys_tournament_memorials) AS boys_live,
       (SELECT count(*) FILTER (WHERE live) FROM girls_tournament_memorials) AS girls_live;

-- ROLLBACK: ALTER TABLE boys_tournament_memorials DROP COLUMN live, DROP COLUMN live_at, DROP COLUMN live_by;
--           ALTER TABLE girls_tournament_memorials DROP COLUMN live, DROP COLUMN live_at, DROP COLUMN live_by;
