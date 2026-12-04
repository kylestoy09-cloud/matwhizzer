-- docs/migrations/20261204_tournament_rating_auto.sql
--
-- Individual tournaments rated by the scale automatically (Kyle 2026-12-04: "please rate individual tournaments
-- automatically and i'll make changes as i see fit"; dual tournaments get no rating — "they operate differently").
-- point_value_auto marks a rating the scale set: the hourly job keeps it in step with the scale as the tournament's
-- teams fill in. Kyle setting a rating (the Hub's point value) clears the mark, and the job never touches it again.
-- Marks the 5 individual tournaments the scale rated on 2026-12-04 (the 12 dual tournaments it rated were cleared).
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.tournament_registry ADD COLUMN IF NOT EXISTS point_value_auto boolean NOT NULL DEFAULT false;
UPDATE public.tournament_registry SET point_value_auto = true
 WHERE id IN ('8336e2aa-19b6-4c7b-b312-7d73e036296a',   -- Blue Knight Tournament
              '99008e25-7a58-473b-9fa4-93431fc7da9d',   -- Golden Eagle Open
              '3671fccc-b8ca-4169-942e-3005d8493257',   -- Bloomfield Holiday Boys Tournament
              'ec617337-a80f-4bea-a98e-3648e3c9832f',   -- West Memorial Brawl
              '7c4128ca-7259-4998-b6da-8e352310f1a7');  -- SHP Alumni Memorial Invitational Tournament

COMMIT;

-- Verify (expect 5)
SELECT count(*) AS auto_rated FROM public.tournament_registry WHERE point_value_auto;

-- ROLLBACK: ALTER TABLE public.tournament_registry DROP COLUMN point_value_auto;
