-- Index check (season-readiness review 2026-11-30). READ ONLY: changes nothing.
-- Paste into the Supabase SQL editor, run, send back the result table.
-- Part 1: every index on the tables the health check showed being read without one.
-- Part 2: the full text of the 8 costliest queries, to see which filter has no index.
SELECT 1 AS part, tablename AS item, indexdef AS value
FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN ('dual_meet_matches', 'dual_meet_matches_girls', 'tournament_entries', 'wrestler_name_aliases',
  'boys_hub_bouts', 'girls_hub_bouts', 'boys_hub_placements', 'lb_rs_wrestler', 'playoff_history_entrants', 'wrestler_match_score_log', 'wrestlers', 'roster_grade_import', 'matches')
UNION ALL
SELECT * FROM (
  SELECT 2, round(total_exec_time / 1000) || ' s, ' || calls || ' calls',
         left(regexp_replace(query, '\s+', ' ', 'g'), 1500)
  FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 8
) q
ORDER BY 1, 2;
