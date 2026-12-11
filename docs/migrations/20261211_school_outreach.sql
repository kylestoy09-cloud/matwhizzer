-- docs/migrations/20261211_school_outreach.sql
--
-- Outreach emails from School Contacts (Kyle 2026-12-11): "i click the email and a template with the coaches name and
-- prefilled email and subject pop up and all i do is review and click send". The page opens a Gmail draft in the
-- admin's own Gmail (to, subject, body filled from a template); the admin reviews and sends it there.
--   1. outreach_templates: the email templates ('coach', 'ad'), subject + body with {placeholders}; edited on the page.
--   2. school_outreach: a row each time a draft is opened for a contact, so the page shows who has been emailed and
--      when (the site can't see whether it was actually sent; a row can be removed on the page).
-- Admin only (service role); RLS on with no policies. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.outreach_templates (
  key         text        PRIMARY KEY CHECK (key IN ('coach', 'ad')),
  subject     text        NOT NULL,
  body        text        NOT NULL,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.outreach_templates ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.outreach_templates TO service_role;

CREATE TABLE IF NOT EXISTS public.school_outreach (
  id          bigserial   PRIMARY KEY,
  school_id   integer     NOT NULL REFERENCES schools(id),
  program     text        CHECK (program IN ('M', 'F', 'Y')),   -- null for the AD (the whole school)
  role        text        NOT NULL CHECK (role IN ('ad', 'coach')),
  email       text        NOT NULL,
  drafted_at  timestamptz NOT NULL DEFAULT now(),
  drafted_by  text
);
CREATE INDEX IF NOT EXISTS school_outreach_school_idx ON public.school_outreach (school_id);
ALTER TABLE public.school_outreach ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_outreach TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.school_outreach_id_seq TO service_role;

COMMIT;

-- Verify: 0, 0
SELECT (SELECT count(*) FROM outreach_templates) AS templates, (SELECT count(*) FROM school_outreach) AS outreach;

-- ROLLBACK: DROP TABLE outreach_templates, school_outreach;
