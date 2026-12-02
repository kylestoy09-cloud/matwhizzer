-- docs/reviews/security_policy_audit_20261201.sql — READ ONLY (season-readiness review, 2026-12-01)
-- Lists what a visitor (anon) or any signed-up account (authenticated) may do in the database, so the open
-- rules can be closed in one migration. Changes nothing. Run in the Supabase SQL editor and paste the result.
SELECT * FROM (
  -- 1. every row-level rule that lets anon / authenticated / everyone WRITE (or read+write with FOR ALL)
  SELECT 'policy' AS kind, tablename AS name, policyname AS detail, cmd AS what, array_to_string(roles, ',') AS who,
         coalesce(qual, '') || ' | ' || coalesce(with_check, '') AS rule
  FROM pg_policies
  WHERE schemaname = 'public' AND cmd <> 'SELECT'
    AND (roles && ARRAY['anon', 'authenticated', 'public']::name[])
  UNION ALL
  -- 2. tables with row-level security OFF (anon / authenticated then get whatever the grants give)
  SELECT 'rls_off', c.relname, '', '', '', ''
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
  UNION ALL
  -- 3. SECURITY DEFINER functions anon or authenticated may run (they bypass row-level security)
  SELECT 'definer_fn', p.proname, pg_get_function_identity_arguments(p.oid), '',
         concat_ws(',', CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE') THEN 'anon' END,
                        CASE WHEN has_function_privilege('authenticated', p.oid, 'EXECUTE') THEN 'authenticated' END), ''
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prosecdef
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  UNION ALL
  -- 4. how is_admin() decides (the rules above may lean on it)
  SELECT 'is_admin_def', p.proname, pg_get_function_identity_arguments(p.oid), '', '', pg_get_functiondef(p.oid)
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'is_admin'
) x
ORDER BY kind, name, detail;
