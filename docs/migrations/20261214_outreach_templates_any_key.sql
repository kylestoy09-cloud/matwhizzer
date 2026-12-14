-- docs/migrations/20261214_outreach_templates_any_key.sql
--
-- outreach_templates: the list of allowed keys is dropped (Kyle 2026-12-14). Every new saved message needed this rule
-- rewritten by hand (three times on 12-14 alone); the code already decides which keys exist (src/lib/approvalTemplates.ts,
-- src/lib/challengeMessages.ts, src/lib/outreach.ts). The key stays the primary key, so one row per message still holds.
-- First use: 'access_existing', the automatic email an existing account gets when it is given school access.
-- Run in the Supabase SQL editor.

ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;

-- Verify (expect 0)
SELECT count(*) AS key_rule_left FROM pg_constraint WHERE conname = 'outreach_templates_key_check';

-- ROLLBACK: re-add the CHECK from docs/migrations/20261214_challenge_messages.sql (after deleting any row with a newer key).
