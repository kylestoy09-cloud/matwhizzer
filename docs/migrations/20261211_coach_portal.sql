-- docs/migrations/20261211_coach_portal.sql
--
-- Coach area (Kyle 2026-12-11; School Partner Program, docs/plans/school_partner_program.md). Invite-only coach
-- accounts (app_users.role 'school' + school_access: one school, one program) get a back end at /coach with six pages:
-- School, Roster, Schedule, Score, Results, Coaches Corner. This migration adds what the first pages need:
--   1. schools.instagram_handle (the School page edits the school's links: website, X/Twitter, Facebook, Instagram).
--   2. school-images: a public storage bucket for logos and banners uploaded on the School page.
--   3. coach_posts: Coaches Corner posts, pinned or not, for the public (followers) or the team only (approved fans).
--   4. school_team_members: the fans a coach has approved for team-only posts ("only limited to authorized followers
--      of the school that the coaches confirm - only they can see team stuff").
--   5. user_messages: a coach can send a pop-up to the school's followers or its approved team ('followers' / 'team'
--      audiences, with school_id + program).
-- Service role only (RLS on, no policies): read and written through the site's own API. Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS instagram_handle text;

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('school-images', 'school-images', true, ARRAY['image/jpeg', 'image/png', 'image/webp'], 5242880)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.coach_posts (
  id              bigserial   PRIMARY KEY,
  school_id       integer     NOT NULL REFERENCES schools(id),
  program         text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  title           text        NOT NULL,
  body            text        NOT NULL,
  audience        text        NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'team')),
  pinned          boolean     NOT NULL DEFAULT false,
  author_user_id  uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS coach_posts_school_idx ON public.coach_posts (school_id, program, created_at DESC);
ALTER TABLE public.coach_posts ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.coach_posts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.coach_posts_id_seq TO service_role;

CREATE TABLE IF NOT EXISTS public.school_team_members (
  school_id    integer     NOT NULL REFERENCES schools(id),
  program      text        NOT NULL CHECK (program IN ('M', 'F', 'Y')),
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by  text,
  approved_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, program, user_id)
);
ALTER TABLE public.school_team_members ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.school_team_members TO service_role;

ALTER TABLE public.user_messages ADD COLUMN IF NOT EXISTS school_id integer REFERENCES schools(id);
ALTER TABLE public.user_messages ADD COLUMN IF NOT EXISTS program text CHECK (program IN ('M', 'F', 'Y'));
ALTER TABLE public.user_messages DROP CONSTRAINT IF EXISTS user_messages_audience_check;
ALTER TABLE public.user_messages ADD CONSTRAINT user_messages_audience_check
  CHECK (audience IN ('all', 'admin', 'school', 'user', 'picked', 'followers', 'team'));

COMMIT;

-- Verify: 1, 1, 0, 0, 1
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'schools' AND column_name = 'instagram_handle') AS instagram,
       (SELECT count(*) FROM storage.buckets WHERE id = 'school-images') AS bucket,
       (SELECT count(*) FROM coach_posts) AS posts,
       (SELECT count(*) FROM school_team_members) AS team,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'user_messages' AND column_name = 'school_id') AS message_school;

-- ROLLBACK:
-- DROP TABLE coach_posts, school_team_members;
-- ALTER TABLE user_messages DROP COLUMN school_id, DROP COLUMN program;
-- (put back the audience check without 'followers', 'team'); ALTER TABLE schools DROP COLUMN instagram_handle;
-- DELETE FROM storage.buckets WHERE id = 'school-images';  (empty it first)
