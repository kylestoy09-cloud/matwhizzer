-- docs/migrations/20261211_result_edits.sql
--
-- Coach area → Results (Kyle 2026-12-11): "a results list that shows all submitted scores and gives them the ability to
-- alter any past results - any edits would be astericks - and marked that it was edited later".
--   dual_meets(_girls).edited_at / edited_by, dual_meet_matches(_girls).edited_at / edited_by: changed after it was
--     saved (the asterisk + "edited later")
--   result_edits: every change, the bout as it was and as it is now, who and when (to check or put back)
-- Service role only for result_edits (RLS on, no policies). Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.dual_meets              ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.dual_meets              ADD COLUMN IF NOT EXISTS edited_by text;
ALTER TABLE public.dual_meets_girls        ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.dual_meets_girls        ADD COLUMN IF NOT EXISTS edited_by text;
ALTER TABLE public.dual_meet_matches       ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.dual_meet_matches       ADD COLUMN IF NOT EXISTS edited_by text;
ALTER TABLE public.dual_meet_matches_girls ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.dual_meet_matches_girls ADD COLUMN IF NOT EXISTS edited_by text;

CREATE TABLE IF NOT EXISTS public.result_edits (
  id            bigserial   PRIMARY KEY,
  gender        text        NOT NULL CHECK (gender IN ('M', 'F')),
  dual_meet_id  uuid        NOT NULL,
  match_id      uuid        NOT NULL,
  school_id     integer     REFERENCES schools(id),     -- the coach's school (null: an admin)
  before        jsonb       NOT NULL,
  after         jsonb       NOT NULL,
  dual_before   jsonb,                                  -- the team scores before
  edited_by     text,
  edited_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS result_edits_dual_idx ON public.result_edits (dual_meet_id);
ALTER TABLE public.result_edits ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.result_edits TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.result_edits_id_seq TO service_role;

COMMIT;

-- Verify: 8, 0
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name IN ('dual_meets', 'dual_meets_girls', 'dual_meet_matches', 'dual_meet_matches_girls') AND column_name IN ('edited_at', 'edited_by')) AS edit_columns,
       (SELECT count(*) FROM result_edits) AS edits;

-- ROLLBACK:
-- DROP TABLE result_edits;
-- ALTER TABLE dual_meets DROP COLUMN edited_at, DROP COLUMN edited_by;  (same for dual_meets_girls, dual_meet_matches, dual_meet_matches_girls)
