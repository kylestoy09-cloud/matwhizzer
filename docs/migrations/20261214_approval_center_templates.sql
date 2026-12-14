-- Approval Center replies (Kyle 2026-12-14): the saved words for each reply sent from the Approval Center.
-- outreach_templates only allowed five keys; this adds the Approval Center's. Nothing else changes.
-- Until this runs, the replies use their starting drafts and can be edited in the box before sending, but "Save as the
-- template" says to run this first.
ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;
ALTER TABLE public.outreach_templates ADD CONSTRAINT outreach_templates_key_check CHECK (key IN (
  'coach', 'ad', 'invite', 'tournament', 'scoring_on',
  'scoring_off', 'scoring_course', 'access_on', 'access_declined', 'request_done', 'request_declined', 'upload_done'));

-- check: 1 row, and the definition lists the new keys
SELECT pg_get_constraintdef(oid) AS allowed_keys FROM pg_constraint WHERE conname = 'outreach_templates_key_check';
