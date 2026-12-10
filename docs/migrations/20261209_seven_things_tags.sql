-- docs/migrations/20261209_seven_things_tags.sql
--
-- 7 Things tags (Kyle 2026-12-09: "i should be able to tag wrestlers and teams so that these issues get attached to their
-- profile and we can eventually add a news line that links to articles linked to them"). In a box he types #Name; the
-- hub matches it to a wrestler or school and he locks it with a check. The locked tags live in the edition's tabs
-- (tabs[].tags, one list per box: the linked text and who it is); the site shows the name as a link to the profile.
-- These tables are the same tags as rows, rebuilt from the edition on every save, so a profile can find the editions
-- and boxes that tag it (the news line, later). One per side. Written only by /api/admin/seven-things (service role).
-- A tagged wrestler or school can't be deleted (no cascade): it is in an article. Deleting an edition takes its tags.
-- Run in the Supabase SQL editor.

BEGIN;

DO $$
DECLARE g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %1$s_seven_things_tags (
        id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        edition_id  uuid        NOT NULL REFERENCES %1$s_seven_things(id) ON DELETE CASCADE,
        tab_key     text        NOT NULL,          -- 'state', 'section:North I', …
        box         smallint    NOT NULL,          -- the box's place, 1-7
        kind        text        NOT NULL CHECK (kind IN ('wrestler', 'school')),
        wrestler_id uuid        REFERENCES wrestlers(id),
        school_id   integer     REFERENCES schools(id),
        tag_text    text        NOT NULL,          -- the words linked in the box
        created_at  timestamptz NOT NULL DEFAULT now(),
        CHECK ((kind = 'wrestler') = (wrestler_id IS NOT NULL) AND (kind = 'school') = (school_id IS NOT NULL))
      );
      CREATE INDEX IF NOT EXISTS %1$s_seven_things_tags_edition_idx  ON %1$s_seven_things_tags (edition_id);
      CREATE INDEX IF NOT EXISTS %1$s_seven_things_tags_wrestler_idx ON %1$s_seven_things_tags (wrestler_id) WHERE wrestler_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS %1$s_seven_things_tags_school_idx   ON %1$s_seven_things_tags (school_id)   WHERE school_id IS NOT NULL;
      ALTER TABLE %1$s_seven_things_tags ENABLE ROW LEVEL SECURITY;
      GRANT ALL ON %1$s_seven_things_tags TO service_role;
    $f$, g);
  END LOOP;
END $$;

COMMIT;

-- Verify: both tables exist and are empty
SELECT (SELECT count(*) FROM boys_seven_things_tags) AS boys_rows, (SELECT count(*) FROM girls_seven_things_tags) AS girls_rows;
