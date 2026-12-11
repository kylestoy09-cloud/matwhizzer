-- docs/migrations/20261211_coach_deductions.sql
--
-- Team point deductions from coaches (Kyle 2026-12-11): "we need to give coaches the ability to add team point
-- deductions - they should be able to designate it for team or for a wrestler".
--   dual_meet_deductions(_girls) + weight, wrestler_id (a wrestler's deduction; null = the team's), added_by (a coach or
--     admin added it here; null = it came from an import, and only those added here can be taken off here)
--   live_deductions: the deductions on a dual while it is scored live (card side a = away, b = home; points < 0);
--     finalize copies them onto the official dual. They go with the live dual if it is reset.
-- Service role only for live_deductions (RLS on, no policies). Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.dual_meet_deductions       ADD COLUMN IF NOT EXISTS weight      integer;
ALTER TABLE public.dual_meet_deductions       ADD COLUMN IF NOT EXISTS wrestler_id uuid REFERENCES wrestlers(id);
ALTER TABLE public.dual_meet_deductions       ADD COLUMN IF NOT EXISTS added_by    text;
ALTER TABLE public.dual_meet_deductions_girls ADD COLUMN IF NOT EXISTS weight      integer;
ALTER TABLE public.dual_meet_deductions_girls ADD COLUMN IF NOT EXISTS wrestler_id uuid REFERENCES wrestlers(id);
ALTER TABLE public.dual_meet_deductions_girls ADD COLUMN IF NOT EXISTS added_by    text;

CREATE TABLE IF NOT EXISTS public.live_deductions (
  id           bigserial   PRIMARY KEY,
  card_id      uuid        NOT NULL REFERENCES public.live_duals(card_id) ON DELETE CASCADE,
  side         text        NOT NULL CHECK (side IN ('a', 'b')),
  points       numeric     NOT NULL CHECK (points < 0),
  reason       text        NOT NULL,
  weight       integer,
  wrestler_id  uuid        REFERENCES wrestlers(id),
  added_by     text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_deductions_card_idx ON public.live_deductions (card_id);
ALTER TABLE public.live_deductions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.live_deductions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.live_deductions_id_seq TO service_role;

COMMIT;

-- verify: expect 6, 0
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
          AND table_name IN ('dual_meet_deductions', 'dual_meet_deductions_girls') AND column_name IN ('weight', 'wrestler_id', 'added_by')) AS deduction_columns,
       (SELECT count(*) FROM public.live_deductions) AS live_deductions;
