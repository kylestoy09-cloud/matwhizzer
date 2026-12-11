// Partner schools (Kyle 2026-12-11: "If a school creates a log in - mark them a partner school - i'll also mark schools
// as partner if we receive their match data via email"). Per program, on school_program_partners
// (docs/migrations/20261211_partner_schools.sql). A coach signing in to the coach area marks it (via 'login', and
// whizzer_account with it); Kyle marks the email ones on School Contacts (via 'email').
import type { SupabaseClient } from '@supabase/supabase-js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
const known = new Set<string>()   // already partners (this server instance): no query on every page

/** a coach of this program signed in: it's a partner from now (an existing partner is left as it is) */
export async function markPartnerOnLogin(db: Db, schoolId: number, program: 'M' | 'F', by: string | null) {
  const key = `${schoolId}:${program}`
  if (known.has(key)) return
  const { data, error } = await db.from('school_program_partners').select('partner').eq('school_id', schoolId).eq('program', program).maybeSingle()
  if (error) return   // before the migration
  if (data?.partner) { known.add(key); return }
  const now = new Date().toISOString()
  const r = await db.from('school_program_partners').upsert({ school_id: schoolId, program, partner: true, partner_since: now, partner_via: 'login', whizzer_account: true, updated_by: by, updated_at: now }, { onConflict: 'school_id,program' })
  if (!r.error) known.add(key)
}
