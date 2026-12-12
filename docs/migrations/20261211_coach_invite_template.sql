-- Coach invite email template (Kyle 2026-12-11): "on the user profile page, school tab, i can invite a coach - i need
-- to be able to control that messaging". The invite's subject + body are saved as outreach_templates key 'invite'
-- (edited in Admin → User Profiles → Schools → Invite email). Until one is saved, the built-in wording is used.
BEGIN;
ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;
ALTER TABLE public.outreach_templates ADD CONSTRAINT outreach_templates_key_check CHECK (key IN ('coach', 'ad', 'invite'));
COMMIT;

-- verify: 1
SELECT count(*) AS invite_allowed FROM pg_constraint
WHERE conname = 'outreach_templates_key_check' AND pg_get_constraintdef(oid) LIKE '%invite%';
