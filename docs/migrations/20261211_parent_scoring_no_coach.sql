-- Parent scoring where a school has no coach account yet (Kyle 2026-12-11: "if a school has no admin profile - i am going to
-- allow parents to score this if the school signs up, part of the process will be asking them if they still want parent a
-- with access to scoring"). Mat Whizzer turns a parent on (Admin → School Requests → Parent scoring); when the program's
-- head coach arrives, the coach area asks whether each one keeps it.
--   score_granted_by  who turned scoring on (an admin's email for Mat Whizzer; a coach's email for the coach)
--   score_by_admin    Mat Whizzer turned it on (no coach yet)
--   coach_kept_at     the head coach answered "keep" (a "remove" turns scoring off)
BEGIN;
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS score_granted_by text;
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS score_by_admin   boolean NOT NULL DEFAULT false;
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS coach_kept_at    timestamptz;
COMMIT;

-- verify: 3
SELECT count(*) AS columns FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'school_team_members' AND column_name IN ('score_granted_by', 'score_by_admin', 'coach_kept_at');
