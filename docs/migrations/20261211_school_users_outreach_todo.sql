-- docs/migrations/20261211_school_users_outreach_todo.sql
--
-- Two things (Kyle 2026-12-11):
-- 1. Coach area → Users: "give schools the ability to add other users to access that school - then give only the head
--    coach the ability to turn those users on and off". school_access.access 'owner' = the head coach (set up by Mat
--    Whizzer), 'scorer' = another user the school added (assistant, scorer, staff). active: on or off (the head coach
--    switches the others; an off user can't open the coach area). added_by: who added them.
-- 2. School Contacts → To do: "a list i can just scroll down of all the schools, contact name - email button ... as my
--    guys add more emails to the list, add them to the bottom". outreach_queue keeps when each contact (school, role,
--    program, email) was first seen, so new ones line up at the bottom. Sent = a school_outreach row for it.
-- Service role only (RLS on, no policies). Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.school_access ADD COLUMN IF NOT EXISTS active   boolean NOT NULL DEFAULT true;
ALTER TABLE public.school_access ADD COLUMN IF NOT EXISTS added_by text;

CREATE TABLE IF NOT EXISTS public.outreach_queue (
  key            text        PRIMARY KEY,             -- school_id:role:program:email
  school_id      integer     NOT NULL REFERENCES schools(id),
  role           text        NOT NULL CHECK (role IN ('ad', 'coach')),
  program        text        CHECK (program IN ('M', 'F')),   -- null for the AD
  email          text        NOT NULL,
  first_seen_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.outreach_queue ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.outreach_queue TO service_role;

COMMIT;

-- verify: expect 2, 0
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'school_access' AND column_name IN ('active', 'added_by')) AS access_columns,
       (SELECT count(*) FROM public.outreach_queue) AS queue;
