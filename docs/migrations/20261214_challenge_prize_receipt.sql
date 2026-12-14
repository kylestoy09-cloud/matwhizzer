-- docs/migrations/20261214_challenge_prize_receipt.sql
--
-- Daily Challenge prize (Kyle 2026-12-14): the message sent to a winner by hand from the leaderboard, and the
-- "did you get it?" check a week after the prize is marked mailed. On "yes" the winner's name, size and address are
-- erased from the row (received_at stays, as the record that it arrived).
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.daily_challenge_claims
  ADD COLUMN IF NOT EXISTS message_title text,
  ADD COLUMN IF NOT EXISTS message_body  text,
  ADD COLUMN IF NOT EXISTS received_at   timestamptz,
  ADD COLUMN IF NOT EXISTS receipt_no_at timestamptz;
COMMIT;

-- Verify (expect 4)
SELECT count(*) AS new_columns FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'daily_challenge_claims'
  AND column_name IN ('message_title', 'message_body', 'received_at', 'receipt_no_at');

-- ROLLBACK: ALTER TABLE public.daily_challenge_claims DROP COLUMN message_title, DROP COLUMN message_body, DROP COLUMN received_at, DROP COLUMN receipt_no_at;
