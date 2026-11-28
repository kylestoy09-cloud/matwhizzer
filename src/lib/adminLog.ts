// The admin activity log (admin_activity_log). The server key can't insert into the table directly ("permission
// denied"): writes go through log_admin_activity (docs/migrations/20260824_admin_activity_log.sql), as the Transfers tool
// does. Found 2026-11-28: the intake tools' direct inserts had all been dropped. A failed log never fails the action;
// it's reported in the server logs.
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function logAdmin(db: SupabaseClient<any, any, any>, e: { admin_email: string | null; action: string; details?: unknown; entity_type?: string; entity_id?: string | null }) {
  const { error } = await db.rpc('log_admin_activity', {
    p_admin_email: e.admin_email ?? '', p_action: e.action, p_entity_type: e.entity_type ?? e.action.replace(/_(boys|girls)$/, ''),
    p_entity_id: e.entity_id ?? null, p_details: (e.details ?? null) as never,
  })
  if (error) console.error(`[admin log] ${e.action}: ${error.message}`)
  return error
}
