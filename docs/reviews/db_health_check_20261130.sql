-- Database health check (season-readiness review 2026-11-30). READ ONLY: changes nothing.
-- Paste into the Supabase SQL editor and run; send back the result table.
-- Answers: is the data bigger than the Micro plan's 1 GB of memory, how often reads come from memory vs disk, which
-- tables are read without an index, how many connections are open, and which queries cost the most time.
WITH
size AS (
  SELECT 1 AS ord, 'database' AS section, 'total size' AS item, pg_size_pretty(pg_database_size(current_database())) AS value
),
tables AS (
  SELECT 2, 'largest tables', c.relname,
         pg_size_pretty(pg_total_relation_size(c.oid)) || ' (data ' || pg_size_pretty(pg_relation_size(c.oid)) || ', indexes ' || pg_size_pretty(pg_indexes_size(c.oid)) || ', ~' || to_char(c.reltuples::bigint, 'FM999,999,999') || ' rows)'
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
  ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 15
),
hits AS (
  SELECT 3, 'memory hit rate', 'tables',
         round(100.0 * sum(heap_blks_hit) / nullif(sum(heap_blks_hit) + sum(heap_blks_read), 0), 2) || '%'
  FROM pg_statio_user_tables
  UNION ALL
  SELECT 3, 'memory hit rate', 'indexes',
         round(100.0 * sum(idx_blks_hit) / nullif(sum(idx_blks_hit) + sum(idx_blks_read), 0), 2) || '%'
  FROM pg_statio_user_indexes
),
scans AS (
  SELECT 4, 'read without an index', relname,
         to_char(seq_scan, 'FM999,999,999') || ' full scans, ' || to_char(seq_tup_read, 'FM999,999,999,999') || ' rows read; index scans ' || to_char(coalesce(idx_scan, 0), 'FM999,999,999')
  FROM pg_stat_user_tables
  WHERE seq_scan > 100 AND n_live_tup > 5000
  ORDER BY seq_tup_read DESC LIMIT 12
),
conns AS (
  SELECT 5, 'connections', coalesce(state, 'other'), count(*)::text
  FROM pg_stat_activity GROUP BY state
  UNION ALL
  SELECT 5, 'connections', 'max allowed', current_setting('max_connections')
),
mem AS (
  SELECT 6, 'settings', name, setting || coalesce(' ' || unit, '')
  FROM pg_settings WHERE name IN ('shared_buffers', 'effective_cache_size', 'work_mem')
),
slow AS (
  SELECT 7, 'costliest queries (total time)',
         left(regexp_replace(query, '\s+', ' ', 'g'), 140),
         round(total_exec_time / 1000) || ' s total, ' || calls || ' calls, ' || round(mean_exec_time::numeric, 1) || ' ms avg'
  FROM pg_stat_statements
  ORDER BY total_exec_time DESC LIMIT 12
)
SELECT * FROM size UNION ALL SELECT * FROM tables UNION ALL SELECT * FROM hits UNION ALL SELECT * FROM scans
UNION ALL SELECT * FROM conns UNION ALL SELECT * FROM mem UNION ALL SELECT * FROM slow
ORDER BY 1;
