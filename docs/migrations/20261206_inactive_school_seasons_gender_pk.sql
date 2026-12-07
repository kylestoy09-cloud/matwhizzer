-- docs/migrations/20261206_inactive_school_seasons_gender_pk.sql
--
-- A school can be inactive (or merged into a co-op) separately for boys and girls in the same season (Kyle 2026-12-06:
-- the girls Belvidere/North Warren/Hackettstown co-op wouldn't save — North Warren is already merged into Belvidere on
-- the boys side for 2026-27, and the table's primary key was still (school_id, season_id)). 20260827 added the gender
-- column and a UNIQUE (school_id, season_id, gender), but the original PRIMARY KEY (school_id, season_id) stayed, so a
-- second side's row for the same school and season was still refused. Every writer already keys on all three
-- (onConflict 'school_id,season_id,gender'). No row conflicts: the old key is stricter than the new one.
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.inactive_school_seasons DROP CONSTRAINT IF EXISTS inactive_school_seasons_pkey;
ALTER TABLE public.inactive_school_seasons ADD CONSTRAINT inactive_school_seasons_pkey PRIMARY KEY (school_id, season_id, gender);

COMMIT;

-- Verify (expect: school_id, season_id, gender)
SELECT a.attname
FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
WHERE i.indrelid = 'public.inactive_school_seasons'::regclass AND i.indisprimary
ORDER BY array_position(i.indkey, a.attnum);

-- ROLLBACK (only while no school is inactive on both sides for one season):
-- ALTER TABLE public.inactive_school_seasons DROP CONSTRAINT inactive_school_seasons_pkey;
-- ALTER TABLE public.inactive_school_seasons ADD CONSTRAINT inactive_school_seasons_pkey PRIMARY KEY (school_id, season_id);
