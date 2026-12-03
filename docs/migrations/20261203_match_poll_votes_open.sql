-- docs/migrations/20261203_match_poll_votes_open.sql
--
-- The match card winner poll, open to everyone (Kyle 2026-12-03: "just make everything public to start ... i don't care if
-- anyone votes a thousand times. let it go."). Was: signed in, one vote per account (20261203_match_poll_votes.sql).
--   No account needed (user_id kept when someone is signed in, else null); any number of votes; the split shows to all.
--   The table itself stays server-only (the poll's API reads and writes it; it still closes voting at the meet's start).
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.match_poll_votes DROP CONSTRAINT IF EXISTS match_poll_votes_pkey;
ALTER TABLE public.match_poll_votes ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY;
ALTER TABLE public.match_poll_votes ALTER COLUMN user_id DROP NOT NULL;
GRANT USAGE, SELECT ON SEQUENCE public.match_poll_votes_id_seq TO service_role;

COMMIT;

-- Verify (expect: has_id true, user_id_nullable YES, pk match_poll_votes_pkey on id)
SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'match_poll_votes' AND column_name = 'id') AS has_id,
       (SELECT is_nullable FROM information_schema.columns WHERE table_name = 'match_poll_votes' AND column_name = 'user_id') AS user_id_nullable,
       (SELECT conname || ' on ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.match_poll_votes'::regclass AND contype = 'p') AS pk;
