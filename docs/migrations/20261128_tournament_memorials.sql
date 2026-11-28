-- docs/migrations/20261128_tournament_memorials.sql
--
-- Memorial tournaments (Kyle 2026-11-28): "research these tournaments with people's names attached to them and
-- include their story on the tournament or dual tournament page… add a section for memorial tournament and i can mark
-- if it is. you can guess to start… then any that are memorials get added to the about memorial page and i can add a
-- picture and little write up about each."
-- One row per tournament (all its seasons): keyed by its first edition (in_season_tournaments.prior_id chain back to
-- the start), so the mark, the honoree's story and the photo carry to every year without being redone.
--   is_memorial  the mark (Tournament Hub list)
--   guessed      Claude's first guess, not yet looked at by Kyle
--   honoree / story / photo_url / sources  the About page (story drafted from research, Kyle edits; photo his)
-- One table per side. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS boys_tournament_memorials (
  root_id      uuid        PRIMARY KEY REFERENCES in_season_tournaments(id),
  is_memorial  boolean     NOT NULL DEFAULT false,
  guessed      boolean     NOT NULL DEFAULT false,
  honoree      text,
  story        text,
  photo_url    text,
  sources      text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text
);
CREATE TABLE IF NOT EXISTS girls_tournament_memorials (
  root_id      uuid        PRIMARY KEY REFERENCES in_season_tournaments_girls(id),
  is_memorial  boolean     NOT NULL DEFAULT false,
  guessed      boolean     NOT NULL DEFAULT false,
  honoree      text,
  story        text,
  photo_url    text,
  sources      text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text
);
ALTER TABLE boys_tournament_memorials ENABLE ROW LEVEL SECURITY;
ALTER TABLE girls_tournament_memorials ENABLE ROW LEVEL SECURITY;
GRANT ALL ON boys_tournament_memorials, girls_tournament_memorials TO service_role;

COMMIT;

-- Verify: both tables exist and are empty
SELECT (SELECT count(*) FROM boys_tournament_memorials) AS boys_rows, (SELECT count(*) FROM girls_tournament_memorials) AS girls_rows;

-- ROLLBACK: DROP TABLE boys_tournament_memorials, girls_tournament_memorials;
