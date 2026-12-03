-- docs/migrations/20261203_tournament_schedule_link.sql
--
-- The Tournament Hub and the Schedule Import, linked (Kyle 2026-12-02: "the hub should create a tournament on the
-- schedule and the schedule import should feed into the schedule and tournament as well whether it be by creating or
-- adding schools to an existing tournament"; "when tournaments are set up and confirmed for a new season on the
-- tournament hub, that should create the tournament on the schedule too").
--   1. The Hub tournament is the record; its schedule event hangs off it: one event per tournament
--      ({side}_schedule_events.tournament_id, unique, a real link), girls jamborees the same (girls_schedule_events
--      .jamboree_id → jamborees_girls). The event's teams are the tournament's team list (schedules add to it, Kyle adds
--      by hand, results later).
--      Two tournaments had two events each (Mustang Invitational 11 + 3 teams, Union County Conference 16 + 11 teams):
--      each pair is merged into one event first (teams, ways it was written and schedule lines joined; the extra goes).
--   2. Dual tournaments are Hub tournaments too: in_season_tournaments(_girls).kind 'tournament' | 'dual_tournament',
--      tournament_registry.event_type gains 'dual_tournament'.
--   3. Boys have no jamborees (Kyle 2026-12-02: "only on the girls side"): the empty boys jamborees table and the
--      boys dual_meets.jamboree_id link are dropped (0 rows / 0 set, counted 2026-12-02; the site reads them girls-only
--      since the 12-02 deploy), and a boys schedule event can't be a jamboree.
-- Run in the Supabase SQL editor.

BEGIN;

-- 1a. one event per tournament: merge the doubles (the one with the most teams keeps)
DO $$
DECLARE g text; r record;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    FOR r IN EXECUTE format($f$
      SELECT tournament_id, (array_agg(id ORDER BY cardinality(teams) DESC, created_at))[1] AS keep,
             (array_agg(id ORDER BY cardinality(teams) DESC, created_at))[2:] AS extra
      FROM %1$s_schedule_events WHERE tournament_id IS NOT NULL GROUP BY tournament_id HAVING count(*) > 1 $f$, g)
    LOOP
      EXECUTE format($f$
        UPDATE %1$s_schedule_events k SET
          teams   = ARRAY(SELECT DISTINCT unnest(k.teams || (SELECT coalesce(array_agg(t), '{}') FROM %1$s_schedule_events x, unnest(x.teams) t WHERE x.id = ANY($2)))),
          aliases = ARRAY(SELECT DISTINCT unnest(k.aliases || (SELECT coalesce(array_agg(a), '{}') FROM %1$s_schedule_events x, unnest(x.aliases) a WHERE x.id = ANY($2)))),
          updated_at = now()
        WHERE k.id = $1;
        $f$, g) USING r.keep, r.extra;
      EXECUTE format('UPDATE %1$s_schedule_listings SET event_id = $1 WHERE event_id = ANY($2)', g) USING r.keep, r.extra;
      EXECUTE format('UPDATE %1$s_schedule_listings SET pinned_event_id = $1 WHERE pinned_event_id = ANY($2)', g) USING r.keep, r.extra;
      EXECUTE format('DELETE FROM %1$s_schedule_events WHERE id = ANY($1)', g) USING r.extra;
      RAISE NOTICE '% tournament %: kept %, merged %', g, r.tournament_id, r.keep, r.extra;
    END LOOP;
  END LOOP;
END $$;

-- 1b. the link: a real one, one event per tournament
ALTER TABLE boys_schedule_events  DROP CONSTRAINT IF EXISTS boys_schedule_events_tournament_fk;
ALTER TABLE boys_schedule_events  ADD CONSTRAINT boys_schedule_events_tournament_fk  FOREIGN KEY (tournament_id) REFERENCES in_season_tournaments(id)       ON DELETE SET NULL;
ALTER TABLE girls_schedule_events DROP CONSTRAINT IF EXISTS girls_schedule_events_tournament_fk;
ALTER TABLE girls_schedule_events ADD CONSTRAINT girls_schedule_events_tournament_fk FOREIGN KEY (tournament_id) REFERENCES in_season_tournaments_girls(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS boys_schedule_events_tournament_uq  ON boys_schedule_events  (tournament_id) WHERE tournament_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS girls_schedule_events_tournament_uq ON girls_schedule_events (tournament_id) WHERE tournament_id IS NOT NULL;
ALTER TABLE girls_schedule_events ADD COLUMN IF NOT EXISTS jamboree_id uuid REFERENCES jamborees_girls(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS girls_schedule_events_jamboree_uq ON girls_schedule_events (jamboree_id) WHERE jamboree_id IS NOT NULL;

-- 2. dual tournaments in the Hub
ALTER TABLE in_season_tournaments       ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'tournament' CHECK (kind IN ('tournament', 'dual_tournament'));
ALTER TABLE in_season_tournaments_girls ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'tournament' CHECK (kind IN ('tournament', 'dual_tournament'));
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.tournament_registry'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%event_type%' LOOP
    EXECUTE format('ALTER TABLE public.tournament_registry DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE tournament_registry ADD CONSTRAINT tournament_registry_event_type_check CHECK (event_type IN ('tournament', 'dual_tournament', 'jamboree'));

-- 3. no boys jamborees
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM dual_meets WHERE jamboree_id IS NOT NULL) THEN RAISE EXCEPTION 'boys dual_meets has jamboree links: stop'; END IF;
  IF EXISTS (SELECT 1 FROM jamborees) THEN RAISE EXCEPTION 'boys jamborees has rows: stop'; END IF;
  IF EXISTS (SELECT 1 FROM boys_schedule_events WHERE kind = 'jamboree') THEN RAISE EXCEPTION 'boys schedule has jamboree events: stop'; END IF;
END $$;
ALTER TABLE dual_meets DROP COLUMN IF EXISTS jamboree_id;
DROP TABLE IF EXISTS jamborees;
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.boys_schedule_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE public.boys_schedule_events DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE boys_schedule_events ADD CONSTRAINT boys_schedule_events_kind_check CHECK (kind IN ('dual', 'tri', 'quad', 'tournament', 'dual_tournament', 'jv'));

COMMIT;

-- Verify (expect: 0 doubles, boys_jamborees_table false, boys_dm_jamboree_col false, kind columns 2)
SELECT
  (SELECT count(*) FROM (SELECT tournament_id FROM boys_schedule_events WHERE tournament_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d) AS doubles,
  to_regclass('public.jamborees') IS NOT NULL AS boys_jamborees_table,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'dual_meets' AND column_name = 'jamboree_id') AS boys_dm_jamboree_col,
  (SELECT count(*) FROM information_schema.columns WHERE column_name = 'kind' AND table_name IN ('in_season_tournaments', 'in_season_tournaments_girls')) AS kind_columns;
