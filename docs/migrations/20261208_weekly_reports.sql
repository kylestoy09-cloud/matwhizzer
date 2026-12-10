-- docs/migrations/20261208_weekly_reports.sql
--
-- The Weekly Report (Kyle 2026-12-08). Each side's Upcoming Week report, one row per Monday–Sunday week: Kyle builds the
-- Upcoming Week Snap Shot in the 7 Things Hub (src/lib/weekAhead.ts), checks the lines he wants and publishes them
-- (usually Sunday). picks = the checked lines, each with its date — a line whose date has passed drops off the public
-- report. The week's other tab, This Week's Report, needs no table: it is the lines marked "Weekly" on that week's
-- 7 Things Daily Reports (saved with each edition).
-- Written and read by /api/admin/weekly-report; the public pages read published rows. Service role only.
-- Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['boys_weekly_reports', 'girls_weekly_reports'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %I (
        id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id     integer     NOT NULL REFERENCES seasons(id),
        week_start    date        NOT NULL UNIQUE,            -- the Monday
        picks         jsonb       NOT NULL DEFAULT '[]'::jsonb,
        status        text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        published_at  timestamptz,
        created_by    text,
        created_at    timestamptz NOT NULL DEFAULT now(),
        updated_at    timestamptz NOT NULL DEFAULT now()
      )$f$, t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT ALL ON %I TO service_role', t);
  END LOOP;
END $$;

COMMIT;

-- Verify: both tables exist and are empty
SELECT (SELECT count(*) FROM boys_weekly_reports) AS boys_weekly_reports, (SELECT count(*) FROM girls_weekly_reports) AS girls_weekly_reports;
