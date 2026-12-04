-- docs/migrations/20261204_freshman_start_points.sql
--
-- Freshman starting points (Kyle 2026-12-04): a freshman with a scored middle school / offseason result starts with
-- postseason points instead of 0 ("so these wrestlers don't start at 0 ... this would stay in that rating section until
-- the new season's post season data replaces"). The offseason score itself has NO bearing on WRR; it only picks the
-- starting band (80+ → 32, 65–79 → 20, 50–64 → 16, 25–49 → 10, below → 4), and Kyle sets each freshman's points weight
-- by weight ("higher ranked lower weights can be expected to do better than high ranked upper weights").
--   One row per freshman roster line ({side}_season_rosters.id) Kyle has reviewed: his points. The rating uses them as
--   the freshman's starting postseason value from his first varsity bout (his profile), until this season's postseason
--   replaces it. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.freshman_start_points (
  roster_line_id  uuid        PRIMARY KEY,
  gender          text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id       integer     NOT NULL,
  school_id       integer,
  weight          integer,
  best_score      numeric,                 -- the offseason score (ranking the results; not WRR)
  best_result     text,                    -- "1st at NHSCA Middle School Nationals 2026"
  band_points     numeric,                 -- the band's default
  points          numeric     NOT NULL CHECK (points >= 0 AND points <= 50),
  set_by          text,
  set_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS freshman_start_points_season_idx ON public.freshman_start_points (gender, season_id);

ALTER TABLE public.freshman_start_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.freshman_start_points FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.freshman_start_points TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.freshman_start_points') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.freshman_start_points) AS reviewed;

-- ROLLBACK: DROP TABLE public.freshman_start_points;
