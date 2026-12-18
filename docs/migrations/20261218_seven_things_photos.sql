-- 7 Things article pictures (Kyle 2026-12-18: "i want pictures for the entire article not for each line - it should go
-- under the header box above the daily report buttons"). One list per edition, per side: [{ "url": …, "caption": … }],
-- pictures kept in the article-photos bucket (20261218_article_photos_bucket.sql). Null / empty = no pictures, so
-- every edition already out is unchanged.
-- Run in the Supabase SQL editor. Verify: the SELECT at the bottom returns photos_columns = 2.
ALTER TABLE boys_seven_things  ADD COLUMN IF NOT EXISTS photos jsonb;
ALTER TABLE girls_seven_things ADD COLUMN IF NOT EXISTS photos jsonb;

SELECT count(*) AS photos_columns FROM information_schema.columns
WHERE table_name IN ('boys_seven_things', 'girls_seven_things') AND column_name = 'photos';

-- ROLLBACK: ALTER TABLE boys_seven_things DROP COLUMN photos; ALTER TABLE girls_seven_things DROP COLUMN photos;
