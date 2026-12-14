-- Automatic reply when a parent is approved to score (Kyle 2026-12-14: "i just approved 4 parents for scoring
-- capabilities - i need a way to send them a message i should be able to set up autoreplies on those").
-- The reply's subject + words are saved as outreach_templates key 'scoring_on'; auto_send says whether it goes out by
-- itself the moment scoring is turned on. Until this runs, the reply can still be sent by hand with the default words.
ALTER TABLE public.outreach_templates DROP CONSTRAINT IF EXISTS outreach_templates_key_check;
ALTER TABLE public.outreach_templates ADD CONSTRAINT outreach_templates_key_check CHECK (key IN ('coach', 'ad', 'invite', 'tournament', 'scoring_on'));
ALTER TABLE public.outreach_templates ADD COLUMN IF NOT EXISTS auto_send boolean NOT NULL DEFAULT false;

-- check: one row, auto_send present
SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'outreach_templates' AND column_name = 'auto_send';
