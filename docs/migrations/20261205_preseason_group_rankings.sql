-- docs/migrations/20261205_preseason_group_rankings.sql
--
-- Preseason county / conference / region rankings (Kyle 2026-12-04: "regions, conferences and counties as a collective
-- ranking out the top 7 for each ... the initial order will be based on wrr. so take all wrestlers in each county, and
-- take the average wrr for entire county then do it by weight"; built 2026-12-05). Preseason only.
--   One row per saved list: side, season, kind ('county' | 'conference' | 'region'), weight (0 = overall), the order
--   (top 7, by name) and each one's average WRR when saved. Service role only. Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.preseason_group_rankings (
  id          bigserial   PRIMARY KEY,
  gender      text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id   integer     NOT NULL,
  kind        text        NOT NULL CHECK (kind IN ('county', 'conference', 'region')),
  weight      integer     NOT NULL DEFAULT 0,    -- 0 = overall
  names       text[]      NOT NULL,              -- rank order, 1 first
  avg_wrr     jsonb       NOT NULL DEFAULT '{}', -- { name: average WRR } when saved
  saved_by    text,
  saved_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gender, season_id, kind, weight)
);

ALTER TABLE public.preseason_group_rankings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.preseason_group_rankings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.preseason_group_rankings TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.preseason_group_rankings_id_seq TO service_role;

COMMIT;

-- Verify (expect true, 0)
SELECT to_regclass('public.preseason_group_rankings') IS NOT NULL AS table_exists, (SELECT count(*) FROM public.preseason_group_rankings) AS saved_lists;

-- ROLLBACK: DROP TABLE public.preseason_group_rankings;
