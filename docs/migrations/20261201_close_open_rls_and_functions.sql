-- docs/migrations/20261201_close_open_rls_and_functions.sql
--
-- Security fix (season-readiness review 2026-12-01; Kyle: "IT IS IMPERATIVE THAT WE FIX THESE GAPING HOLES").
-- Anyone can make an account on the public sign-up page, so "authenticated" means "anyone". The policy audit
-- (docs/reviews/security_policy_audit_20261201.sql) found:
--   1. app_users "users update own": a signed-in account could UPDATE its own row, which holds role → any account
--      could make itself an admin. Nothing in the app writes app_users from the browser (admin-profiles uses the
--      server key), so the policy goes and anon / authenticated lose all write grants on it.
--   2. Admin tables open to every account (FOR ALL TO authenticated USING true): admin_build_health_tasks,
--      admin_chat_messages, admin_chat_poll_votes, admin_chat_polls, admin_season_config, admin_tasks,
--      admin_tool_registry. Now admins only (is_admin()); the admin pages that use them from the browser keep working.
--   3. school_names: insert / update / delete for any account → admins only.
--   4. playoff_seeds and hammer_score_config: "service" policies written FOR ALL TO public USING (true) (the server key
--      never needed them; it bypasses row security) → replaced by read-only policies, so reads are unchanged.
--   5. bracket_picks: insert by anyone straight to the table → removed; votes go through /api/picks (server key).
--   6. users: readable by anyone (usernames, follows), two duplicate insert / update policies, every column writable.
--      Now each account reads and writes only its own row, and only the columns the settings page sets.
--   7. SECURITY DEFINER functions anyone could run: log_admin_activity (fake admin log rows), the import queue
--      publishers, and the data browser's table / column lists → server key only (every caller already uses it).
-- Service role only for the functions. Run in the Supabase SQL editor.

BEGIN;

-- 1. app_users: no self-service writes (the role lives here)
DROP POLICY IF EXISTS "users update own" ON public.app_users;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.app_users FROM anon, authenticated;

-- 2. admin tables: admins only
DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['admin_build_health_tasks', 'admin_chat_messages', 'admin_chat_poll_votes', 'admin_chat_polls',
                           'admin_season_config', 'admin_tasks', 'admin_tool_registry'] LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY admins_only ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;

-- 3. school_names: public read stays; writes admins only
DROP POLICY IF EXISTS "Authenticated delete access on school_names" ON public.school_names;
DROP POLICY IF EXISTS "Authenticated update access on school_names" ON public.school_names;
DROP POLICY IF EXISTS "Authenticated write access on school_names" ON public.school_names;
CREATE POLICY admins_write_school_names ON public.school_names FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.school_names FROM anon;

-- 4. playoff_seeds, hammer_score_config: read-only for the public roles
DROP POLICY IF EXISTS "playoff_seeds_service_all" ON public.playoff_seeds;
CREATE POLICY playoff_seeds_read ON public.playoff_seeds FOR SELECT USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.playoff_seeds FROM anon, authenticated;
DROP POLICY IF EXISTS "Service role write hammer_score_config" ON public.hammer_score_config;
CREATE POLICY hammer_score_config_read ON public.hammer_score_config FOR SELECT USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.hammer_score_config FROM anon, authenticated;

-- 5. bracket_picks: through the server only
DROP POLICY IF EXISTS "bracket_picks_insert" ON public.bracket_picks;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.bracket_picks FROM anon, authenticated;

-- 6. users: own row only, settings columns only (the sign-up trigger handle_new_public_user is SECURITY DEFINER)
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'users' LOOP
    EXECUTE format('DROP POLICY %I ON public.users', p.policyname);
  END LOOP;
END $$;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_read_own   ON public.users FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY users_insert_own ON public.users FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY users_update_own ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
REVOKE ALL ON public.users FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.users FROM authenticated;
GRANT SELECT ON public.users TO authenticated;
GRANT INSERT (id, username, wrestling_preference) ON public.users TO authenticated;
GRANT UPDATE (id, username, primary_school_id, followed_school_ids, followed_wrestler_ids, wrestling_preference) ON public.users TO authenticated;

-- 7. admin / writing SECURITY DEFINER functions: server key only
REVOKE EXECUTE ON FUNCTION public.log_admin_activity(text, text, text, text, jsonb)  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.publish_import_queue_dual_meet(uuid, text)         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.publish_import_queue_tournament(uuid, text)        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_tables()                                FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_table_schema(text)                           FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.log_admin_activity(text, text, text, text, jsonb)  TO service_role;
GRANT  EXECUTE ON FUNCTION public.publish_import_queue_dual_meet(uuid, text)         TO service_role;
GRANT  EXECUTE ON FUNCTION public.publish_import_queue_tournament(uuid, text)        TO service_role;
GRANT  EXECUTE ON FUNCTION public.admin_list_tables()                                TO service_role;
GRANT  EXECUTE ON FUNCTION public.admin_table_schema(text)                           TO service_role;

COMMIT;

-- Verify: should return no rows (no write rule open to every account or the public, no admin function anyone can run)
SELECT 'policy' AS kind, tablename AS name, policyname AS detail FROM pg_policies
WHERE schemaname = 'public' AND cmd <> 'SELECT' AND (roles && ARRAY['anon', 'authenticated', 'public']::name[])
  AND coalesce(qual, '') || coalesce(with_check, '') !~ '(is_admin\(\)|auth\.uid\(\)|app_users)'
UNION ALL
SELECT 'fn', p.proname, '' FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef AND p.proname IN ('log_admin_activity', 'publish_import_queue_dual_meet', 'publish_import_queue_tournament', 'admin_list_tables', 'admin_table_schema')
  AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
