-- Parent-scored duals are verified (Kyle 2026-12-11: "if no dual is set up, they still can score it, but it won't be live
-- and whizzer has to approve it before it goes live. we will verify all parent input duals. we will not verify school user
-- input info").
--   live_duals  by_parent      a parent is (or was) the scorer
--               hidden         not shown live to the public (a dual a parent added that isn't on the schedule)
--               submitted_*    the parent submitted it: it waits for Mat Whizzer (Admin → School Requests → Parent duals)
--               reviewed_*     approved (finalized as the official dual) or rejected
--   {side}_schedule_events  parent_user_id / parent_email: a dual a parent added to score; status 'review' (not on the
--               schedule) until Mat Whizzer approves the result, which pushes it
BEGIN;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS by_parent        boolean NOT NULL DEFAULT false;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS hidden           boolean NOT NULL DEFAULT false;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS submitted_at     timestamptz;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS submitted_by     text;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS submitted_by_id  uuid;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS reviewed_at      timestamptz;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS reviewed_by      text;
ALTER TABLE public.boys_schedule_events  ADD COLUMN IF NOT EXISTS parent_user_id uuid;
ALTER TABLE public.boys_schedule_events  ADD COLUMN IF NOT EXISTS parent_email   text;
ALTER TABLE public.girls_schedule_events ADD COLUMN IF NOT EXISTS parent_user_id uuid;
ALTER TABLE public.girls_schedule_events ADD COLUMN IF NOT EXISTS parent_email   text;
CREATE INDEX IF NOT EXISTS live_duals_submitted_idx ON public.live_duals (submitted_at) WHERE by_parent AND status = 'live';
COMMIT;

-- verify: 11, 0
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND (
     (table_name = 'live_duals' AND column_name IN ('by_parent', 'hidden', 'submitted_at', 'submitted_by', 'submitted_by_id', 'reviewed_at', 'reviewed_by'))
     OR (table_name IN ('boys_schedule_events', 'girls_schedule_events') AND column_name IN ('parent_user_id', 'parent_email')))) AS columns,
  (SELECT count(*) FROM public.live_duals WHERE by_parent) AS parent_duals;
