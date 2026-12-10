-- Home Page Banner goes universal (Kyle 2026-12-10): "home page banner should be truly universal … rotate site wide,
-- not gender specific". One list of banners for the whole site; drop the boys/girls column. The table is empty
-- (verified 2026-12-10, count 0), so nothing is lost.
-- Run in the Supabase SQL editor. Verify: the SELECT at the bottom returns 0 (no gender column left).
DROP INDEX IF EXISTS home_banners_gender_idx;
ALTER TABLE home_banners DROP COLUMN IF EXISTS gender;
CREATE INDEX IF NOT EXISTS home_banners_sort_idx ON home_banners (sort_order);

SELECT count(*) AS gender_columns FROM information_schema.columns WHERE table_name = 'home_banners' AND column_name = 'gender';
