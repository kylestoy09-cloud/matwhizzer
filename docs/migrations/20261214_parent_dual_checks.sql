-- Parent-scored duals checked against the official result (Kyle 2026-12-14: "they need to be verified against the
-- match result that comes in - any disputes need to be resolved… post the email result immediately and we'll settle
-- the issue"). src/lib/parentDualCheck.ts
--   live_duals.checked_*: when a parent's dual was compared with the result that came in (email / import), and how it came out
--   dual_import_disagreements: one row per difference, now per bout — the weight, what differs, the parent's values and
--     the source's values (so either can be put back), whether the source's value was posted, and how it was settled
-- Run in the Supabase SQL editor.
BEGIN;

ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS checked_at     timestamptz;
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS checked_source text;          -- 'email' | 'import'
ALTER TABLE public.live_duals ADD COLUMN IF NOT EXISTS check_result   text;          -- 'match' | 'differs'

ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS card_id    uuid;      -- the parent's live dual
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS weight     integer;
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS match_id   uuid;      -- the official bout
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS source     text;      -- 'email' | 'import'
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS posted     boolean NOT NULL DEFAULT false;   -- the source's value is on the site
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS parent_row jsonb;     -- the bout (or team score) as the parent scored it
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS source_row jsonb;     -- the same, as the source has it
ALTER TABLE public.dual_import_disagreements ADD COLUMN IF NOT EXISTS resolution text;      -- 'source' | 'parent'
CREATE INDEX IF NOT EXISTS dual_import_disagreements_card_idx ON public.dual_import_disagreements (card_id) WHERE resolved_at IS NULL;

COMMIT;

-- verify: expect 11
SELECT count(*) AS new_columns FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'live_duals' AND column_name IN ('checked_at', 'checked_source', 'check_result'))
    OR (table_name = 'dual_import_disagreements' AND column_name IN ('card_id', 'weight', 'match_id', 'source', 'posted', 'parent_row', 'source_row', 'resolution')));
