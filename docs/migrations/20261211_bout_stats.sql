-- docs/migrations/20261211_bout_stats.sql
--
-- Scoring modes + stats (Kyle 2026-12-11): "give the scorer the option of using the running clock or using time
-- estimates or just log the stats without times or just log the final score - they wil also need a stat page".
--   live_bouts.actions / scoring_mode: the scorer's log for a bout while the dual is live
--   dual_meet_matches(_girls).bout_actions / scoring_mode: the log saved with the official bout at finalize
-- bout_actions: [{ period: 1|2|3|'OT'|'TB1'|'TB2'|'UTB', t: seconds into the period or null, by: wrestler id,
--   pts, label: 'Takedown'|'Escape'|'Reversal'|'Back Points (2)'|... }]
-- scoring_mode: 'clock' | 'estimate' | 'stats' | 'final' (final = the score only, no log)
-- Run in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.live_bouts              ADD COLUMN IF NOT EXISTS actions      jsonb;
ALTER TABLE public.live_bouts              ADD COLUMN IF NOT EXISTS scoring_mode text;
ALTER TABLE public.dual_meet_matches       ADD COLUMN IF NOT EXISTS bout_actions jsonb;
ALTER TABLE public.dual_meet_matches       ADD COLUMN IF NOT EXISTS scoring_mode text;
ALTER TABLE public.dual_meet_matches_girls ADD COLUMN IF NOT EXISTS bout_actions jsonb;
ALTER TABLE public.dual_meet_matches_girls ADD COLUMN IF NOT EXISTS scoring_mode text;

COMMIT;

-- verify: expect 6
SELECT count(*) AS stat_columns FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'live_bouts' AND column_name IN ('actions', 'scoring_mode'))
    OR (table_name IN ('dual_meet_matches', 'dual_meet_matches_girls') AND column_name IN ('bout_actions', 'scoring_mode')));
