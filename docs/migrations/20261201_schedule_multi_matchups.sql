-- docs/migrations/20261201_schedule_multi_matchups.sql
--
-- Tris / quads on the master schedule (Kyle 2026-11-30/12-01): a tri or quad is one group whose teams are known even when
-- its venue isn't ("soft hold": pushed with the venue TBD, fixed later — by a later schedule round, by hand at any time,
-- or on results day). Under each group, a matchup for every pair of its teams (everyone wrestles everyone; Kyle: "result
-- day imports clean it up"): scheduled → wrestled (linked to the dual once its result is imported) or didn't happen
-- (confirmed by Kyle on results day, off the schedule).
--   {side}_schedule_events   + venue_status   confirmed (the schedules or Kyle) | assumed (Kyle's guess) | unknown
--                            + venue_set_by   Kyle set the venue: a later schedule that disagrees is flagged, never applied
--                            + teams_set_by   Kyle set the teams: kept through later rounds (a disagreement is flagged)
--                            + venue_note     the flag ("You set Schalick; Vineland's schedule says @ Vineland")
--   {side}_schedule_matchups one pair of a group's teams (school_a < school_b)
-- Service role only. Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE g text; dm text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    dm := CASE g WHEN 'boys' THEN 'dual_meets' ELSE 'dual_meets_girls' END;
    EXECUTE format($f$
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS venue_status text NOT NULL DEFAULT 'unknown'
        CHECK (venue_status IN ('confirmed', 'assumed', 'unknown'));
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS venue_set_by text;
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS teams_set_by text;
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS venue_note text;

      CREATE TABLE IF NOT EXISTS %1$s_schedule_matchups (
        id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id      uuid        NOT NULL REFERENCES %1$s_schedule_events(id) ON DELETE CASCADE,
        school_a      integer     NOT NULL REFERENCES schools(id),
        school_b      integer     NOT NULL REFERENCES schools(id),
        status        text        NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'wrestled', 'didnt_happen')),
        dual_meet_id  uuid        REFERENCES %2$s(id) ON DELETE SET NULL,
        decided_by    text,
        decided_at    timestamptz,
        created_at    timestamptz NOT NULL DEFAULT now(),
        CHECK (school_a < school_b),
        UNIQUE (event_id, school_a, school_b)
      );
      CREATE INDEX IF NOT EXISTS %1$s_schedule_matchups_event ON %1$s_schedule_matchups (event_id);
      ALTER TABLE %1$s_schedule_matchups ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_schedule_matchups TO service_role;

      -- a group the schedules already gave a host: confirmed
      UPDATE %1$s_schedule_events SET venue_status = 'confirmed' WHERE kind IN ('tri', 'quad') AND host_school_id IS NOT NULL AND venue_status = 'unknown';
    $f$, g, dm);
  END LOOP;
END $$;

COMMIT;

-- Verify: the new columns and empty matchup tables
SELECT (SELECT count(*) FROM boys_schedule_matchups) AS boys_matchups, (SELECT count(*) FROM girls_schedule_matchups) AS girls_matchups,
       (SELECT count(*) FROM boys_schedule_events WHERE venue_status = 'confirmed') AS boys_confirmed_venues;
