-- docs/migrations/20261129_ms_hub_class_estimate_sex.sql
--
-- Middle School Hub overhaul (Kyle 2026-11-29). Two columns on mixed_prospects:
--   class_year_estimated  true when class_year was worked out from the kid's divisions and seasons
--                         (src/lib/hubAgeBands.ts estimateClassYear), not read from a results file or set by hand.
--                         A real class year (file, hand, linked wrestler) replaces an estimate and clears the flag.
--   sex                   'M' / 'F' set by hand when the results don't say (mixed divisions). Null = read from the
--                         kid's divisions ("Girls …") or linked wrestler, as before (src/lib/hubSex.ts).
-- Run in the Supabase SQL editor. The estimates are filled afterwards by scripts/ms_hub_class_estimates_20261129.mts.

ALTER TABLE mixed_prospects ADD COLUMN IF NOT EXISTS class_year_estimated boolean NOT NULL DEFAULT false;
ALTER TABLE mixed_prospects ADD COLUMN IF NOT EXISTS sex text CHECK (sex IN ('M', 'F'));

-- check
SELECT count(*) AS prospects, count(*) FILTER (WHERE class_year IS NOT NULL) AS with_class_year,
       count(*) FILTER (WHERE class_year_estimated) AS estimated, count(sex) AS sex_set
FROM mixed_prospects;
