-- docs/migrations/20261202_schedule_event_builder.sql
--
-- Schedule Import: the review becomes an event builder (Kyle 2026-12-01: "if i am reviewing bad data, i need to be able
-- to properly recreate a match. if something says its a quad, it should have the option to select 4 teams for that quad
-- … joe is the name of the quad … i should be able to add the teams, change them, set a host").
--   {side}_schedule_events   + title          a named event's own name ("Joe Dimario Quad"); the site shows it with the
--                                             teams under it (Kyle: "yes to first option"). Null = no name of its own.
--                            + title_set_by   Kyle named it: later rounds keep it
--                            + kind_set_by    Kyle set the kind (dual / tri / quad): later rounds keep it
--   {side}_schedule_listings + pinned_event_id  Kyle tied this schedule line to this event (a merge or a built event):
--                                             every later round puts the line there, whatever the reading rules say,
--                                             so a quad Kyle built never splits apart again
-- Service role only (the tables already are). Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    EXECUTE format($f$
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS title text;
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS title_set_by text;
      ALTER TABLE %1$s_schedule_events ADD COLUMN IF NOT EXISTS kind_set_by text;
      ALTER TABLE %1$s_schedule_listings ADD COLUMN IF NOT EXISTS pinned_event_id uuid REFERENCES %1$s_schedule_events(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS %1$s_schedule_listings_pinned ON %1$s_schedule_listings (pinned_event_id) WHERE pinned_event_id IS NOT NULL;
    $f$, g);
  END LOOP;
END $$;

COMMIT;

-- Verify: the new columns (4 rows per side expected → 8)
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name IN ('title', 'title_set_by', 'kind_set_by', 'pinned_event_id')
  AND table_name IN ('boys_schedule_events', 'girls_schedule_events', 'boys_schedule_listings', 'girls_schedule_listings')
ORDER BY table_name, column_name;
