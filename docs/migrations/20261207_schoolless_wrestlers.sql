-- docs/migrations/20261207_schoolless_wrestlers.sql
--
-- Schoolless wrestlers (Kyle 2026-12-07): returning rated wrestlers (not graduated) who are on no 2026-27 Track roster
-- though their last school loaded one, and haven't transferred. "put everyone else on their team for now — if by january
-- these girls have no matches or aren't found at other schools, we can address — keep these wrestlers in a special
-- review". One row per side, season and wrestler:
--   counted   on their last school's team this season (lineups, team rankings, the school's roster) — the default
--   silent    held for the season, not counted (not wrestling, or Kyle's January bulk) — they may still come back
--   resolved  they turned up: on a Track roster, a transfer, or wrestling (note says where); no longer held
-- Reviewed on the Roster Grade Import tool's Schoolless Wrestlers tab. Admin-only (service role).
-- Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.schoolless_wrestlers (
  gender       text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id    integer     NOT NULL REFERENCES public.seasons(id),
  wrestler_id  uuid        NOT NULL REFERENCES public.wrestlers(id) ON DELETE CASCADE,
  school_id    integer     NOT NULL REFERENCES public.schools(id),   -- their last school (last season's rating)
  last_weight  integer,
  last_wrr     numeric,
  status       text        NOT NULL DEFAULT 'counted' CHECK (status IN ('counted', 'silent', 'resolved')),
  note         text,
  decided_by   text,
  decided_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gender, season_id, wrestler_id)
);
CREATE INDEX IF NOT EXISTS schoolless_wrestlers_school_idx ON public.schoolless_wrestlers (gender, season_id, school_id);

ALTER TABLE public.schoolless_wrestlers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schoolless_wrestlers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schoolless_wrestlers TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.schoolless_wrestlers') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.schoolless_wrestlers) AS rows;

-- ROLLBACK: DROP TABLE public.schoolless_wrestlers;
