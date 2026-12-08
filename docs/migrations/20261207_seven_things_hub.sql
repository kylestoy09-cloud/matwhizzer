-- docs/migrations/20261207_seven_things_hub.sql
--
-- 7 Things Hub (Kyle 2026-12-07; replaces the Article Hub). One table per side. A row is one 7 Things edition:
--   kind 'from_yesterday'  the standard daily one: title "From Yesterday", the sections (boys North I / North II /
--                          Central / South, girls North / South) each on unless made silent, a State tab that starts
--                          off, and every tab with its Daily Report
--   kind 'custom'          the blank one: Kyle's title, any State / section / group / district / region / county /
--                          conference tabs, each with its report on or off
-- tabs (jsonb): [{ key, label, on, things: [7 html strings, in rank order], report_on, picks: [the Snap Shot rows
--   checked], report: the completed report (frozen rows) or null }]
-- One draft at a time per side (Kyle: "using one turns off the other"). Publish sets publish_at (8 AM Eastern the
-- morning after the match day for From Yesterday, the next 8 AM for a blank one; right away when that time has
-- passed) and the issue number (the Preseason Rankings edition is No. 1; each published edition counts up). An edition
-- is live once publish_at has passed — no cron needed. Written only by /api/admin/seven-things (service role); the
-- public card reads through the server.
-- Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %1$s_seven_things (
        id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id     integer     NOT NULL REFERENCES seasons(id),
        kind          text        NOT NULL CHECK (kind IN ('from_yesterday', 'custom')),
        title         text        NOT NULL DEFAULT '',
        covers_date   date,                      -- From Yesterday: the match day it covers
        status        text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled')),
        publish_at    timestamptz,               -- live once this has passed
        issue         integer,                   -- the No. in the header (set on Publish)
        tabs          jsonb       NOT NULL DEFAULT '[]'::jsonb,
        created_at    timestamptz NOT NULL DEFAULT now(),
        created_by    text,
        updated_at    timestamptz NOT NULL DEFAULT now(),
        published_by  text
      );
      CREATE UNIQUE INDEX IF NOT EXISTS %1$s_seven_things_one_draft ON %1$s_seven_things ((true)) WHERE status = 'draft';
      CREATE INDEX IF NOT EXISTS %1$s_seven_things_live_idx ON %1$s_seven_things (status, publish_at DESC);
      ALTER TABLE %1$s_seven_things ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_seven_things TO service_role;
    $f$, g);
  END LOOP;
END $$;

COMMIT;

-- Verify: both tables exist and are empty
SELECT (SELECT count(*) FROM boys_seven_things) AS boys_rows, (SELECT count(*) FROM girls_seven_things) AS girls_rows;
