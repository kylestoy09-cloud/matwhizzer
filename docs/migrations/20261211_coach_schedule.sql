-- docs/migrations/20261211_coach_schedule.sql
--
-- Coach area → Schedule (Kyle 2026-12-11): "schedule (add event's which automatically puts in on calendar. next time
-- other school logs on - they can dispute it, otherwise it's live)".
--   {side}_schedule_events.added_by_school / added_by_email / added_at: an event a coach put on the schedule (live at
--     once, status 'pushed'). A Track schedule round never sends one of these back to review for not being on a Track
--     schedule (src/lib/trackIntake/scheduleReplan.ts).
--   school_change_requests: kind 'schedule' — another school's coach confirms the event or disputes it (and says
--     what's wrong); a dispute alerts Kyle and waits in School Requests. event_side + event_id name the event.
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.boys_schedule_events  ADD COLUMN IF NOT EXISTS added_by_school integer REFERENCES schools(id);
ALTER TABLE public.boys_schedule_events  ADD COLUMN IF NOT EXISTS added_by_email  text;
ALTER TABLE public.boys_schedule_events  ADD COLUMN IF NOT EXISTS added_at        timestamptz;
ALTER TABLE public.girls_schedule_events ADD COLUMN IF NOT EXISTS added_by_school integer REFERENCES schools(id);
ALTER TABLE public.girls_schedule_events ADD COLUMN IF NOT EXISTS added_by_email  text;
ALTER TABLE public.girls_schedule_events ADD COLUMN IF NOT EXISTS added_at        timestamptz;

ALTER TABLE public.school_change_requests DROP CONSTRAINT IF EXISTS school_change_requests_kind_check;
ALTER TABLE public.school_change_requests ADD CONSTRAINT school_change_requests_kind_check
  CHECK (kind IN ('look', 'trophy_case', 'all_time_lineup', 'postseason_history', 'schedule'));
ALTER TABLE public.school_change_requests ADD COLUMN IF NOT EXISTS event_side text CHECK (event_side IN ('boys', 'girls'));
ALTER TABLE public.school_change_requests ADD COLUMN IF NOT EXISTS event_id   uuid;
CREATE INDEX IF NOT EXISTS school_change_requests_event_idx ON public.school_change_requests (event_id);

COMMIT;

-- Verify: 6, 1
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name IN ('boys_schedule_events', 'girls_schedule_events') AND column_name IN ('added_by_school', 'added_by_email', 'added_at')) AS event_columns,
       (SELECT count(*) FROM information_schema.columns WHERE table_name = 'school_change_requests' AND column_name = 'event_id') AS request_event;

-- ROLLBACK:
-- ALTER TABLE boys_schedule_events DROP COLUMN added_by_school, DROP COLUMN added_by_email, DROP COLUMN added_at;
-- ALTER TABLE girls_schedule_events DROP COLUMN added_by_school, DROP COLUMN added_by_email, DROP COLUMN added_at;
-- ALTER TABLE school_change_requests DROP COLUMN event_side, DROP COLUMN event_id;  (and restore the kind check without 'schedule')
