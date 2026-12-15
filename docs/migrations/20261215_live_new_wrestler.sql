-- 2026-12-15  Live scoring: New Wrestler (Kyle: "give them the ability to add New Wrestler and we'll add off the
-- official results ... they can type name if they have it or leave New Wrestler").
-- A weight's side can be someone who isn't on the list: no wrestler id, and the name typed (or 'New Wrestler') here.
-- No profile is made. At finalize the official bout keeps that side empty (the site shows TBD) with the typed name in
-- the existing wrestler_a_name_raw / wrestler_b_name_raw, and Mat Whizzer adds the wrestler afterwards.
ALTER TABLE public.live_bouts ADD COLUMN IF NOT EXISTS away_new_name text;
ALTER TABLE public.live_bouts ADD COLUMN IF NOT EXISTS home_new_name text;

-- verify: expect 2
SELECT count(*) AS new_name_columns FROM information_schema.columns WHERE table_name = 'live_bouts' AND column_name IN ('away_new_name', 'home_new_name');

-- ROLLBACK: ALTER TABLE live_bouts DROP COLUMN away_new_name, DROP COLUMN home_new_name;
