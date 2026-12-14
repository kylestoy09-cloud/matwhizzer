-- docs/migrations/20261214_challenge_messages.sql
--
-- Daily Challenge prize messages (Kyle 2026-12-14): the saved words for the first-place message, the random-winner
-- message and the message on the prize form (outreach_templates keys), and more than one random winner a week (the
-- random-winner message can be sent to any participant), so the one-a-week rule on prizes becomes one a player a week.
-- Run in the Supabase SQL editor.

BEGIN;
ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;
ALTER TABLE public.outreach_templates ADD CONSTRAINT outreach_templates_key_check CHECK (key IN (
  'coach', 'ad', 'invite', 'tournament', 'scoring_on',
  'scoring_off', 'scoring_course', 'access_on', 'access_declined', 'request_done', 'request_declined', 'upload_done',
  'challenge_first', 'challenge_random', 'challenge_form'));

ALTER TABLE public.daily_challenge_claims DROP CONSTRAINT IF EXISTS daily_challenge_claims_sandbox_week_start_kind_key;
ALTER TABLE public.daily_challenge_claims ADD CONSTRAINT daily_challenge_claims_week_kind_player_key UNIQUE (sandbox, week_start, kind, player);
COMMIT;

-- Verify (expect new_rule = 1, old_rule = 0)
SELECT (SELECT count(*) FROM pg_constraint WHERE conname = 'daily_challenge_claims_week_kind_player_key') AS new_rule,
       (SELECT count(*) FROM pg_constraint WHERE conname = 'daily_challenge_claims_sandbox_week_start_kind_key') AS old_rule;

-- ROLLBACK: drop daily_challenge_claims_week_kind_player_key and re-add UNIQUE (sandbox, week_start, kind) (only if no
--           week has two random winners); re-add the key check without the three challenge_ keys.
