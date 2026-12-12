-- Parent scoring (Kyle 2026-12-11): "give coaches the ability to give parents scoring access as well if they want so that
-- their scores can post live, this access would be granted on the user page". A parent (an approved school_team_members
-- row) can be switched on to live score the program's matches; at sign-up, picking a school can ask to score.
--   can_score           the head coach (or a Mat Whizzer admin) turned scoring on for this parent
--   score_requested_at  the parent asked to score (sign-up); shown to the coach with the request
BEGIN;
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS can_score boolean NOT NULL DEFAULT false;
ALTER TABLE public.school_team_members ADD COLUMN IF NOT EXISTS score_requested_at timestamptz;
CREATE INDEX IF NOT EXISTS school_team_members_scorers_idx ON public.school_team_members (user_id) WHERE can_score;
COMMIT;

-- verify: 2, 0
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'school_team_members' AND column_name IN ('can_score', 'score_requested_at')) AS columns,
  (SELECT count(*) FROM public.school_team_members WHERE can_score) AS scorers;
