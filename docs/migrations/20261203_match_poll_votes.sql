-- docs/migrations/20261203_match_poll_votes.sql
--
-- The match card's winner poll, counted for real (Kyle 2026-12-03: keep the winner poll; "work on the poll
-- infrastructure"). The test card's poll was a stand-in (fixed 47 / 31, the vote kept only in the voter's browser).
--   One vote per account per card, as the site's daily polls (signed in, poll_votes). A card is one dual: a scheduled dual
--   (boys/girls_schedule_events.id), one pairing of a tri / quad (boys/girls_schedule_matchups.id), or a wrestled dual
--   (dual_meets / dual_meets_girls .id) — all uuids, so card_id is the card's own id; gender keeps the sides apart.
--   choice: 'a' = the away team (the card's left), 'b' = the home team.
-- Service role only (the API checks the account and the lock): RLS on with no policies, as every new table since the
-- 12-01 lockdown; GRANT in this file (new tables get no privileges by default here).
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.match_poll_votes (
  card_id    uuid        NOT NULL,
  gender     text        NOT NULL CHECK (gender IN ('M', 'F')),
  user_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  choice     text        NOT NULL CHECK (choice IN ('a', 'b')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, user_id)
);
CREATE INDEX IF NOT EXISTS match_poll_votes_card_idx ON public.match_poll_votes (card_id, choice);

ALTER TABLE public.match_poll_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.match_poll_votes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.match_poll_votes TO service_role;

COMMIT;

-- Verify (expect: table true, rls true, 0 rows)
SELECT to_regclass('public.match_poll_votes') IS NOT NULL AS table_exists,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.match_poll_votes'::regclass) AS rls_on,
       (SELECT count(*) FROM public.match_poll_votes) AS votes;
