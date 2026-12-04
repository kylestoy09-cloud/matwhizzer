-- docs/migrations/20261204_live_dual_scoring.sql
--
-- Match card Part 2: live scoring by admins (Kyle 2026-12-02/03: "fan scoring needs to be shut off ... only given to
-- admins and if any admin scores a match, it goes live for everyone"; "live scoring would be scored by whizzer
-- employees so it will be 100% and in some cases more right than track"; one scorer per dual with a take-over).
--   live_duals   one per match card (a scheduled dual's event id, or a tri / quad pairing's matchup id): its scorer
--                (one at a time; heartbeat_at shows they're still there), the running team score, and once final the
--                official dual it became.
--   live_bouts   each weight of it: the lineup (the projected wrestlers, the scorer can change any) and the result.
--   dual_meets(_girls).live_scored / live_card_id   the official dual came from live scoring: a later TrackWrestling
--                import never writes over it (it already skips a dual on file) — a difference is recorded instead.
--   dual_import_disagreements   where the import and the live-scored result differ, for review.
-- Service role only (RLS on, no policies; GRANTs here). Run in the Supabase SQL editor.

BEGIN;

CREATE TABLE IF NOT EXISTS public.live_duals (
  card_id         uuid        PRIMARY KEY,
  gender          text        NOT NULL CHECK (gender IN ('M', 'F')),
  season_id       integer     NOT NULL,
  meet_date       date        NOT NULL,
  away_school_id  integer     REFERENCES public.schools(id),
  home_school_id  integer     REFERENCES public.schools(id),
  status          text        NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'final')),
  scorer_id       uuid,
  scorer_email    text,
  claimed_at      timestamptz,
  heartbeat_at    timestamptz,
  away_score      numeric     NOT NULL DEFAULT 0,
  home_score      numeric     NOT NULL DEFAULT 0,
  dual_meet_id    uuid,
  finalized_at    timestamptz,
  finalized_by    text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.live_bouts (
  card_id            uuid        NOT NULL REFERENCES public.live_duals(card_id) ON DELETE CASCADE,
  weight             integer     NOT NULL,
  order_index        integer     NOT NULL,
  away_wrestler_id   uuid        REFERENCES public.wrestlers(id),
  home_wrestler_id   uuid        REFERENCES public.wrestlers(id),
  away_open          boolean     NOT NULL DEFAULT false,   -- no one at this weight (a forfeit)
  home_open          boolean     NOT NULL DEFAULT false,
  winner             text        CHECK (winner IN ('a', 'b')),   -- a = away, b = home
  result_type        text,                                  -- DEC / MD / TF / FALL / FORFEIT / INJ / DQ / DFF
  winner_score       integer,
  loser_score        integer,
  fall_time_seconds  integer,
  away_points        numeric     NOT NULL DEFAULT 0,
  home_points        numeric     NOT NULL DEFAULT 0,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, weight)
);

ALTER TABLE public.dual_meets       ADD COLUMN IF NOT EXISTS live_scored  boolean NOT NULL DEFAULT false;
ALTER TABLE public.dual_meets       ADD COLUMN IF NOT EXISTS live_card_id uuid;
ALTER TABLE public.dual_meets_girls ADD COLUMN IF NOT EXISTS live_scored  boolean NOT NULL DEFAULT false;
ALTER TABLE public.dual_meets_girls ADD COLUMN IF NOT EXISTS live_card_id uuid;

CREATE TABLE IF NOT EXISTS public.dual_import_disagreements (
  id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gender        text        NOT NULL CHECK (gender IN ('M', 'F')),
  dual_meet_id  uuid        NOT NULL,
  meet_date     date        NOT NULL,
  what          text        NOT NULL,        -- "team score", "120 winner", ...
  live_value    text,
  import_value  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  resolved_at   timestamptz,
  resolved_by   text
);
CREATE INDEX IF NOT EXISTS dual_import_disagreements_open_idx ON public.dual_import_disagreements (meet_date) WHERE resolved_at IS NULL;

ALTER TABLE public.live_duals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_bouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dual_import_disagreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_duals, public.live_bouts, public.dual_import_disagreements FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_duals, public.live_bouts, public.dual_import_disagreements TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.dual_import_disagreements_id_seq TO service_role;

COMMIT;

-- Verify (expect: three tables true, live_scored on both dual tables true, 0 rows each)
SELECT to_regclass('public.live_duals') IS NOT NULL AS live_duals,
       to_regclass('public.live_bouts') IS NOT NULL AS live_bouts,
       to_regclass('public.dual_import_disagreements') IS NOT NULL AS disagreements,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'dual_meets' AND column_name = 'live_scored') AS boys_live_scored,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'dual_meets_girls' AND column_name = 'live_scored') AS girls_live_scored,
       (SELECT count(*) FROM public.live_duals) AS live_rows;

-- ROLLBACK: DROP TABLE public.live_bouts, public.live_duals, public.dual_import_disagreements;
--           ALTER TABLE public.dual_meets DROP COLUMN live_scored, DROP COLUMN live_card_id;
--           ALTER TABLE public.dual_meets_girls DROP COLUMN live_scored, DROP COLUMN live_card_id;
