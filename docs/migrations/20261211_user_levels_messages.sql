-- docs/migrations/20261211_user_levels_messages.sql
--
-- User Profiles (Kyle 2026-12-11; School Partner Program, docs/plans/school_partner_program.md). Three user levels:
-- admin, school, user (app_users.role 'admin' | 'school' | 'fan'; 'fan' shows as "User"). Plus a message center:
-- "an internal message center to send messages to users that pop up automatically when they sign in."
--   1. app_users.role may be 'school'. Every admin gate checks role = 'admin' exactly, so a school account never
--      gets into /admin or /api/admin.
--   2. school_access: which school programs a school account controls ('M' boys, 'F' girls, 'Y' youth later), as
--      'owner' (the school's own account) or 'scorer' (a parent the school adds to help score; later).
--   3. user_messages: a message, who gets it (everyone, one level, or picked accounts), optional link and days.
--   4. user_message_reads: who has closed which message (closed = it doesn't pop up again).
-- Service role only (RLS on, no policies): the site reads and writes these through its own API.
-- Run in the Supabase SQL editor.

BEGIN;

-- 1. the school level (existing values: 'admin', 'fan')
ALTER TABLE public.app_users DROP CONSTRAINT IF EXISTS app_users_role_check;
ALTER TABLE public.app_users ADD CONSTRAINT app_users_role_check CHECK (role IS NULL OR role IN ('admin', 'school', 'fan'));

-- 2. school accounts → their school programs
CREATE TABLE IF NOT EXISTS public.school_access (
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id   integer     NOT NULL REFERENCES schools(id),
  program     text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  access      text        NOT NULL DEFAULT 'owner' CHECK (access IN ('owner', 'scorer')),
  granted_by  text,
  granted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, school_id, program)
);
CREATE INDEX IF NOT EXISTS school_access_school_idx ON public.school_access (school_id, program);
ALTER TABLE public.school_access ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_access TO service_role;

-- 3. messages
CREATE TABLE IF NOT EXISTS public.user_messages (
  id          bigserial   PRIMARY KEY,
  title       text        NOT NULL,
  body        text        NOT NULL,
  link_text   text,
  link_href   text,
  audience    text        NOT NULL CHECK (audience IN ('all', 'admin', 'school', 'user', 'picked')),
  user_ids    uuid[]      NOT NULL DEFAULT '{}',          -- audience 'picked'
  active      boolean     NOT NULL DEFAULT true,
  starts_on   date,
  ends_on     date,
  created_by  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_messages ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.user_messages TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.user_messages_id_seq TO service_role;

-- 4. closed messages
CREATE TABLE IF NOT EXISTS public.user_message_reads (
  message_id  bigint      NOT NULL REFERENCES public.user_messages(id) ON DELETE CASCADE,
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seen_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS user_message_reads_user_idx ON public.user_message_reads (user_id);
ALTER TABLE public.user_message_reads ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.user_message_reads TO service_role;

COMMIT;

-- Verify: role_check 1, and 0, 0, 0
SELECT (SELECT count(*) FROM pg_constraint WHERE conname = 'app_users_role_check') AS role_check,
       (SELECT count(*) FROM school_access) AS school_access,
       (SELECT count(*) FROM user_messages) AS messages,
       (SELECT count(*) FROM user_message_reads) AS reads;

-- ROLLBACK:
-- DROP TABLE user_message_reads, user_messages, school_access;
-- ALTER TABLE app_users DROP CONSTRAINT app_users_role_check;
