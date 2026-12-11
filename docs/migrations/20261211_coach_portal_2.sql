-- docs/migrations/20261211_coach_portal_2.sql
--
-- Coach area, Kyle's answers (2026-12-11):
--   1. "give them access to only their gender's school page": school_program_profiles holds each program's own
--      mascot, nickname, founded year and links. The boys page and girls page read their own row (blank = the
--      school's value), so a girls coach's edits never change the boys page.
--   3. Coaches Corner is public or private (school_program_partners.corner_private). Private: parents request access
--      (school_team_members.status 'pending'), the coach sees their email and approves. Public: nobody needs approval.
--   4/5. school_change_requests: what a coach can't change directly comes to Mat Whizzer to approve or resolve —
--      the look (logo, colors, banner: "they can request to change and we will approve"), and trophy case / all-time
--      lineup / postseason history, which a coach confirms or disputes ("when they dispute, they have to tell us
--      what's wrong").
-- Service role only (RLS on, no policies). Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.school_program_profiles (
  school_id         integer     NOT NULL REFERENCES schools(id),
  program           text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  mascot            text,
  nickname          text,
  founded_year      integer,
  website_url       text,
  twitter_handle    text,
  facebook_url      text,
  instagram_handle  text,
  updated_by        text,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, program)
);
ALTER TABLE public.school_program_profiles ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_program_profiles TO service_role;

ALTER TABLE public.school_program_partners ADD COLUMN IF NOT EXISTS corner_private boolean NOT NULL DEFAULT false;

ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved'));
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS requested_at timestamptz;
ALTER TABLE public.school_team_members ALTER COLUMN approved_at DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.school_change_requests (
  id                bigserial   PRIMARY KEY,
  school_id         integer     NOT NULL REFERENCES schools(id),
  program           text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  kind              text        NOT NULL CHECK (kind IN ('look', 'trophy_case', 'all_time_lineup', 'postseason_history')),
  action            text        NOT NULL CHECK (action IN ('change', 'confirm', 'dispute')),
  proposed          jsonb,                 -- a look change: the new logo / colors
  note              text,                  -- a dispute: what's wrong (required)
  status            text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'declined', 'resolved')),
  created_by_user   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_email  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  resolved_by       text,
  resolved_at       timestamptz,
  admin_note        text
);
CREATE INDEX IF NOT EXISTS school_change_requests_open_idx ON public.school_change_requests (status, created_at);
CREATE INDEX IF NOT EXISTS school_change_requests_school_idx ON public.school_change_requests (school_id, program);
ALTER TABLE public.school_change_requests ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_change_requests TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.school_change_requests_id_seq TO service_role;

COMMIT;

-- Verify: 0, 1, 1, 0
SELECT (SELECT count(*) FROM school_program_profiles) AS program_profiles,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'school_program_partners' AND column_name = 'corner_private') AS corner_private,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'school_team_members' AND column_name = 'status') AS team_status,
       (SELECT count(*) FROM school_change_requests) AS requests;

-- ROLLBACK:
-- DROP TABLE school_program_profiles, school_change_requests;
-- ALTER TABLE school_program_partners DROP COLUMN corner_private;
-- ALTER TABLE school_team_members DROP COLUMN status, DROP COLUMN requested_at;  (approved_at stays nullable)
