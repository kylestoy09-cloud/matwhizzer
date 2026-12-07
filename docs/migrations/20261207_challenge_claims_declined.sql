-- docs/migrations/20261207_challenge_claims_declined.sql
--
-- Daily Challenge prize: a winner can say "no thanks" (Kyle 2026-12-07: "give them an option to say no thanks").
-- declined_at is set instead of the size and address; the "You won" notice stops, and the Winners tab shows it.
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.daily_challenge_claims ADD COLUMN IF NOT EXISTS declined_at timestamptz;
COMMIT;

-- Verify (expect 1)
SELECT count(*) AS has_declined_at FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'daily_challenge_claims' AND column_name = 'declined_at';

-- ROLLBACK: ALTER TABLE public.daily_challenge_claims DROP COLUMN declined_at;
