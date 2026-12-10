-- 7 Things author line (Kyle 2026-12-10): "a spot to change the author - prefill with K. Stoy but let us change it if
-- someone else does it". One author per edition, per side. Empty (null) = K. Stoy, so every edition already out keeps
-- "- K. Stoy". The Preseason Rankings card is always "- Whizzer Staff" (set in code, not stored).
-- Run in the Supabase SQL editor. Verify: the SELECT at the bottom returns author_columns = 2.
ALTER TABLE boys_seven_things  ADD COLUMN IF NOT EXISTS author text;
ALTER TABLE girls_seven_things ADD COLUMN IF NOT EXISTS author text;

SELECT count(*) AS author_columns FROM information_schema.columns
WHERE table_name IN ('boys_seven_things', 'girls_seven_things') AND column_name = 'author';
