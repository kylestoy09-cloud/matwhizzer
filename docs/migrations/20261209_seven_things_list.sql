-- The 7 Things List (Kyle 2026-12-09): signed-in fans sign up to get each 7 Things edition by email, boys and girls
-- separately ("users can choose both"), and choose when: every edition, only when it mentions their schools or
-- wrestlers, or only when it has their section's tab. Every email carries a one-click unsubscribe link (token).
--   {g}_seven_things_list   one row per fan on that side's list (no row = not on the list)
--   {g}_seven_things_sends  one row per edition per fan it went to: an edition never goes to the same fan twice
-- Run in the Supabase SQL editor. Verify: the SELECT at the bottom returns two rows of zeros.
DO $$
DECLARE g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['boys', 'girls'] LOOP
    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %1$I (
        user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
        mode       text NOT NULL DEFAULT 'all' CHECK (mode IN ('all', 'mine', 'section')),
        section    text,
        token      uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK (mode <> 'section' OR section IS NOT NULL)
      )$f$, g || '_seven_things_list');
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', g || '_seven_things_list');
    EXECUTE format('GRANT ALL ON %I TO service_role', g || '_seven_things_list');

    EXECUTE format($f$
      CREATE TABLE IF NOT EXISTS %1$I (
        edition_id uuid NOT NULL REFERENCES %2$I(id) ON DELETE CASCADE,
        user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        email      text NOT NULL,
        status     text NOT NULL CHECK (status IN ('sent', 'failed')),
        error      text,
        sent_at    timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (edition_id, user_id)
      )$f$, g || '_seven_things_sends', g || '_seven_things');
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', g || '_seven_things_sends');
    EXECUTE format('GRANT ALL ON %I TO service_role', g || '_seven_things_sends');
  END LOOP;
END $$;

SELECT
  (SELECT count(*) FROM boys_seven_things_list)   AS boys_list,
  (SELECT count(*) FROM girls_seven_things_list)  AS girls_list,
  (SELECT count(*) FROM boys_seven_things_sends)  AS boys_sends,
  (SELECT count(*) FROM girls_seven_things_sends) AS girls_sends;
