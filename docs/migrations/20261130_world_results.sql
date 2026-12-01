-- docs/migrations/20261130_world_results.sql
--
-- World stage results (Kyle 2026-11-30): the US representatives at the senior World Championships and the Olympics,
-- starting with Men's Freestyle (History/us_mens_freestyle_worlds_olympics_1904_2026.csv), each rep cross-referenced to
-- an NJSIAA wrestler (anyone on an NJSIAA postseason record: Kyle, "just match the world list to our data base of
-- njsiaa wrestlers"). Modeled on the college tables (20261117_college_results.sql): Non-NJSIAA menu → Men's Freestyle
-- (Progress · Review · Matched · Championships), a red, white and blue banner on the profile, an Insight page.
-- Kept apart from the NJSIAA tables: never reaches state leaderboards, history pages or ratings.
--   boys_world_events   one event: style ('Men''s Freestyle'; Greco / women's later), event ('Olympics', 'Worlds',
--                       'Non-Olympic Worlds' — 2016 / 2024, the non-Olympic weights), year, location; reviewed_at when
--                       Kyle has reviewed that year (Progress grid green)
--   boys_world_entries  one US rep: weight as printed ('74 kg'), name as printed, finish as printed ('1st (Gold)',
--                       'DNP', 'DNC (Boycott)'), place (null when not placed), notes; the match to our wrestler:
--                       match_status auto (certain) / review (waiting for Kyle) / confirmed / not_ours / none
--   boys_world_bouts    a rep's bouts at that event, researched (round, opponent and country, won, score, how), with
--                       the source page
-- Written by /api/admin/world and scripts (service role). Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS boys_world_events (
  id          serial      PRIMARY KEY,
  style       text        NOT NULL DEFAULT 'Men''s Freestyle',
  event       text        NOT NULL CHECK (event IN ('Olympics', 'Worlds', 'Non-Olympic Worlds')),
  year        integer     NOT NULL,
  location    text,
  source      text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  imported_by text,
  reviewed_at timestamptz,
  reviewed_by text,
  UNIQUE (style, event, year)
);

CREATE TABLE IF NOT EXISTS boys_world_entries (
  id           bigserial   PRIMARY KEY,
  event_id     integer     NOT NULL REFERENCES boys_world_events(id) ON DELETE CASCADE,
  weight       text        NOT NULL,                 -- as printed: '74 kg', '47.6 kg'
  name         text        NOT NULL,                 -- as printed
  finish       text,                                 -- as printed: '1st (Gold)', '9th', 'DNP', 'DNC (Boycott)'
  place        integer,                              -- 1, 2, 3 … ; null when not placed
  notes        text,
  wrestler_id  uuid        REFERENCES wrestlers(id) ON DELETE SET NULL,
  match_status text        NOT NULL DEFAULT 'none' CHECK (match_status IN ('auto', 'review', 'confirmed', 'not_ours', 'none')),
  match_note   text,                                 -- JSON: { note, candidates }
  reviewed_at  timestamptz,
  reviewed_by  text,
  UNIQUE (event_id, weight, name)
);
CREATE INDEX IF NOT EXISTS boys_world_entries_wrestler_idx ON boys_world_entries (wrestler_id);
CREATE INDEX IF NOT EXISTS boys_world_entries_status_idx   ON boys_world_entries (match_status);

CREATE TABLE IF NOT EXISTS boys_world_bouts (
  id               bigserial   PRIMARY KEY,
  entry_id         bigint      NOT NULL REFERENCES boys_world_entries(id) ON DELETE CASCADE,
  sort             integer     NOT NULL DEFAULT 0,   -- order wrestled
  round            text,                             -- 'Qualification', '1/8 Final', 'Final', 'Repechage', 'Bronze'
  opponent         text,
  opponent_country text,                             -- 'IRI', 'RUS' …
  won              boolean     NOT NULL,
  score            text,                             -- '10-0', '3-2'
  result_type      text        CHECK (result_type IN ('dec', 'vsu', 'vfa', 'vin', 'vfo', 'dsq', 'vca')),  -- UWW: points / technical superiority / fall / injury / forfeit / disqualification / cautions
  source           text                              -- the page the bout was taken from
);
CREATE INDEX IF NOT EXISTS boys_world_bouts_entry_idx ON boys_world_bouts (entry_id);

ALTER TABLE boys_world_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE boys_world_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE boys_world_bouts   ENABLE ROW LEVEL SECURITY;
GRANT ALL ON boys_world_events, boys_world_entries, boys_world_bouts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE boys_world_events_id_seq, boys_world_entries_id_seq, boys_world_bouts_id_seq TO service_role;

COMMIT;

-- Verify: all empty, and the service role can read them
SELECT (SELECT count(*) FROM boys_world_events) AS events, (SELECT count(*) FROM boys_world_entries) AS entries, (SELECT count(*) FROM boys_world_bouts) AS bouts;
