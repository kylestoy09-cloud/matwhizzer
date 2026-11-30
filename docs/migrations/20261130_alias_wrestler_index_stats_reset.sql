-- docs/migrations/20261130_alias_wrestler_index_stats_reset.sql
--
-- Season-readiness review 2026-11-30 (Supabase health check). wrestler_name_aliases is looked up by wrestler
-- (src/lib/hubSchools.ts, the ratings job, roster review, profiles) but had no index on wrestler_id: 22,056 full scans,
-- 296 million rows read. This adds it.
-- Then the query statistics start over, so the next health check (docs/reviews/db_health_check_20261130.sql,
-- in ~2 days) shows only traffic since today's caching changes, not months of old code paths. Resetting statistics
-- changes no data. Run in the Supabase SQL editor.

CREATE INDEX IF NOT EXISTS wrestler_name_aliases_wrestler_idx ON public.wrestler_name_aliases (wrestler_id);
ANALYZE public.wrestler_name_aliases;

SELECT pg_stat_statements_reset();
-- (pg_stat_reset: not allowed on Supabase, 2026-11-30; table scan counts keep their totals, compare against today's)

SELECT indexname FROM pg_indexes WHERE tablename = 'wrestler_name_aliases' AND indexname = 'wrestler_name_aliases_wrestler_idx';

-- ROLLBACK: DROP INDEX IF EXISTS public.wrestler_name_aliases_wrestler_idx;
