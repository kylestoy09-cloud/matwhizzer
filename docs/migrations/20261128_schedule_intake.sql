-- docs/migrations/20261128_schedule_intake.sql
--
-- Preseason step 4, the Schedule Import (Kyle 2026-11-28), in rounds (11/28, 12/7, 12/21, 1/10). Every school's Track
-- schedule is read; each dual is checked from both sides (same date, same home team), tris and quads are gathered into
-- one event ("<Host> Quad"), tournaments into the season's tournament table; what's settled is pushed to the master
-- schedule. Kept apart from dual_meets on purpose: every row there is a wrestled dual (records, power points and W-L read
-- it), and a scheduled one isn't. The results import links an event to its dual / tournament once it's wrestled.
--
--   {side}_schedule_listings  one line of one school's schedule, as Track lists it (kept across rounds: last_seen moves)
--   {side}_schedule_events    the events the listings make
--       kind    dual | tri | quad | tournament | dual_tournament | jamboree | jv
--       status  ready (settled, not pushed) | review | held (Kyle: wait for a later round) | pushed (on the master
--               schedule) | hidden (not needed: JV)
--       key     what identifies it across rounds: "dual|<date>|<low id>|<high id>", "multi|<date>|<host or first team>",
--               "tournament|<loose name>|<season>"
--   {side}_schedule_loads     each school's loads (round, lines, varsity events)
-- One table per side. Service role only. Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %1$s_schedule_events (
        id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id       integer     NOT NULL REFERENCES seasons(id),
        key             text        NOT NULL,
        kind            text        NOT NULL CHECK (kind IN ('dual', 'tri', 'quad', 'tournament', 'dual_tournament', 'jamboree', 'jv')),
        name            text        NOT NULL,
        date_start      date        NOT NULL,
        date_end        date,
        meet_time       text,
        host_school_id  integer     REFERENCES schools(id),
        home_school_id  integer     REFERENCES schools(id),     -- duals: the home team
        away_school_id  integer     REFERENCES schools(id),
        teams           integer[]   NOT NULL DEFAULT '{}',      -- every school at it (ours)
        other_teams     text[]      NOT NULL DEFAULT '{}',      -- named, but not a school of ours (out of state, TBD, unknown)
        out_of_state    boolean     NOT NULL DEFAULT false,
        tournament_id   uuid,                                   -- the season's tournament (in_season_tournaments), when matched
        aliases         text[]      NOT NULL DEFAULT '{}',      -- every way the schedules wrote it
        status          text        NOT NULL DEFAULT 'review' CHECK (status IN ('ready', 'review', 'held', 'pushed', 'hidden')),
        reason          text,
        decided_by      text,
        decided_at      timestamptz,
        pushed_at       timestamptz,
        first_round     integer     NOT NULL DEFAULT 1,
        changed_round   integer,                                -- a later round changed it (date, home, teams)
        created_at      timestamptz NOT NULL DEFAULT now(),
        updated_at      timestamptz NOT NULL DEFAULT now(),
        UNIQUE (season_id, key)
      );
      ALTER TABLE %1$s_schedule_events ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_schedule_events TO service_role;

      CREATE TABLE IF NOT EXISTS %1$s_schedule_listings (
        id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id   integer     NOT NULL REFERENCES seasons(id),
        school_id   integer     NOT NULL REFERENCES schools(id),   -- whose schedule it's on
        date_start  date        NOT NULL,
        date_end    date,
        raw_name    text        NOT NULL,
        meet_time   text,
        level       text,
        stream      text,
        event_id    uuid        REFERENCES %1$s_schedule_events(id) ON DELETE SET NULL,
        first_round integer     NOT NULL DEFAULT 1,
        first_seen  timestamptz NOT NULL DEFAULT now(),
        last_seen   timestamptz NOT NULL DEFAULT now(),
        UNIQUE (season_id, school_id, date_start, raw_name)
      );
      CREATE INDEX IF NOT EXISTS %1$s_schedule_listings_event ON %1$s_schedule_listings (event_id);
      ALTER TABLE %1$s_schedule_listings ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_schedule_listings TO service_role;

      CREATE TABLE IF NOT EXISTS %1$s_schedule_loads (
        id          bigserial   PRIMARY KEY,
        season_id   integer     NOT NULL REFERENCES seasons(id),
        school_id   integer     NOT NULL REFERENCES schools(id),
        track_team  text        NOT NULL,
        round       integer     NOT NULL,
        lines       integer     NOT NULL,
        varsity     integer     NOT NULL,                    -- events that count (not JV)
        loaded_at   timestamptz NOT NULL DEFAULT now(),
        loaded_by   text
      );
      CREATE INDEX IF NOT EXISTS %1$s_schedule_loads_school ON %1$s_schedule_loads (season_id, school_id);
      ALTER TABLE %1$s_schedule_loads ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_schedule_loads TO service_role;
      GRANT USAGE ON SEQUENCE %1$s_schedule_loads_id_seq TO service_role;
    $f$, g);
  END LOOP;
END $$;

COMMIT;

-- Verify: six tables, empty
SELECT (SELECT count(*) FROM boys_schedule_events) AS boys_events, (SELECT count(*) FROM girls_schedule_events) AS girls_events,
       (SELECT count(*) FROM boys_schedule_listings) AS boys_listings, (SELECT count(*) FROM girls_schedule_listings) AS girls_listings,
       (SELECT count(*) FROM boys_schedule_loads) AS boys_loads, (SELECT count(*) FROM girls_schedule_loads) AS girls_loads;

-- ROLLBACK: DROP TABLE boys_schedule_listings, girls_schedule_listings, boys_schedule_events, girls_schedule_events,
--                      boys_schedule_loads, girls_schedule_loads;
