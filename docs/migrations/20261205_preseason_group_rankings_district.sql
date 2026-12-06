-- docs/migrations/20261205_preseason_group_rankings_district.sql
--
-- Preseason group rankings get districts (Kyle 2026-12-05: "we should also have a district one too"): the kind check
-- allows 'district' next to county / conference / region. Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.preseason_group_rankings DROP CONSTRAINT IF EXISTS preseason_group_rankings_kind_check;
ALTER TABLE public.preseason_group_rankings ADD CONSTRAINT preseason_group_rankings_kind_check
  CHECK (kind IN ('county', 'conference', 'region', 'district'));

COMMIT;

-- Verify (expect the check to list district)
SELECT pg_get_constraintdef(oid) AS kind_check FROM pg_constraint WHERE conname = 'preseason_group_rankings_kind_check';

-- ROLLBACK: (no district rows first) ALTER TABLE public.preseason_group_rankings DROP CONSTRAINT preseason_group_rankings_kind_check;
--   ALTER TABLE public.preseason_group_rankings ADD CONSTRAINT preseason_group_rankings_kind_check CHECK (kind IN ('county', 'conference', 'region'));
