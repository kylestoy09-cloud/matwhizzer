-- Bad contact emails (Kyle 2026-12-11: "on the school contacts, completed list, let me mark an email as bad - this removes it
-- from the list and anytime someone is adding emails, if they come across that one for that person, reject it").
-- One row per school the contact belongs to (a co-op coach: the co-op's school, where the coach row is).
-- Every place a contact email is saved refuses one listed here for that school (src/lib/badEmails.ts).
BEGIN;
CREATE TABLE IF NOT EXISTS public.bad_contact_emails (
  id          bigserial   PRIMARY KEY,
  email       text        NOT NULL,                 -- lower case
  school_id   integer     NOT NULL REFERENCES schools(id),
  role        text        NOT NULL CHECK (role IN ('ad', 'coach')),
  program     text        CHECK (program IN ('M', 'F')),
  name        text,                                 -- the contact it was on
  marked_by   text,
  marked_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, school_id)
);
ALTER TABLE public.bad_contact_emails ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.bad_contact_emails TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.bad_contact_emails_id_seq TO service_role;
COMMIT;

-- verify: 1, 0
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'bad_contact_emails') AS tbl,
       (SELECT count(*) FROM public.bad_contact_emails) AS rows;
