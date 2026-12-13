-- docs/migrations/20261213_tournament_contacts.sql
--
-- Tournament contacts (Kyle 2026-12-13: "tournament director name and email ... on the school contacts page, create a
-- tab - tournament contacts ... add an email template for tournament contacts"). Each tournament's director, entered on
-- its Overview as the tournament data is imported; then every director is emailed (to be added as the media contact,
-- and for memorial blurbs).
--   1. tournament_contacts: one row per tournament (boys and girls tournaments are separate records), its director's
--      name and email, and when the outreach email was opened for it. Kept in its own table, service role only, so a
--      director's email is never readable from the public tournament tables.
--   2. outreach_templates: one more template, 'tournament' (beside 'coach', 'ad' and the coach 'invite').
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tournament_contacts (
  gender                    text        NOT NULL CHECK (gender IN ('M', 'F')),
  in_season_tournament_id   uuid        NOT NULL,
  director_name             text,
  director_email            text,
  emailed_at                timestamptz,
  emailed_by                text,
  updated_by                text,
  updated_at                timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, in_season_tournament_id)
);
ALTER TABLE public.tournament_contacts ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.tournament_contacts TO service_role;

ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;
ALTER TABLE public.outreach_templates ADD CONSTRAINT outreach_templates_key_check CHECK (key IN ('coach', 'ad', 'invite', 'tournament'));

COMMIT;

-- Verify: 0 rows, and the four template keys allowed
SELECT (SELECT count(*) FROM tournament_contacts) AS contacts,
       (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'outreach_templates_key_check') AS template_keys;
