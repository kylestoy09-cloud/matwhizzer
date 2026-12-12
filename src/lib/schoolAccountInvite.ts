// An account for a school user, by email (Kyle 2026-12-11): an account that already exists keeps its password and is made
// a school account; a new one gets an invite to set a password. Used by Admin → User Profiles (head coaches) and the
// coach area's Users page (the school's other users).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { sendAuthEmail } from '@/lib/authEmail'

type Db = ReturnType<typeof createSupabaseAdmin>
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function findOrInviteSchoolUser(db: Db, email: string, intro: string, custom?: { subject: string; html: string }): Promise<{ userId: string; invited: boolean } | { error: string }> {
  let userId: string | null = null
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return { error: error.message }
    userId = data.users.find(u => u.email?.toLowerCase() === email)?.id ?? null
    if (data.users.length < 1000) break
  }
  let invited = false
  if (!userId) {
    const r = await sendAuthEmail({ type: 'invite', email, intro, custom })
    if (r.error || !r.userId) return { error: r.error ?? 'Could not create the account' }
    userId = r.userId; invited = true
  }
  const { data: app } = await db.from('app_users').select('role').eq('id', userId).maybeSingle()
  if (app?.role === 'admin') return { error: 'That email is an admin account' }
  const { error } = await db.from('app_users').upsert({ id: userId, role: 'school' }, { onConflict: 'id' })
  if (error) return { error: error.message }
  return { userId, invited }
}

/** gives an account access to a school's programs (rows it already has are left alone) */
export async function grantSchoolAccess(db: Db, userId: string, schoolId: number, programs: ('M' | 'F')[], access: 'owner' | 'scorer', by: string | null) {
  const { data: have, error } = await db.from('school_access').select('program').eq('user_id', userId).eq('school_id', schoolId)
  if (error) return { error: error.message }
  const add = programs.filter(p => !(have ?? []).some(h => h.program === p))
  if (!add.length) return { ok: true }
  const r = await db.from('school_access').insert(add.map(p => ({ user_id: userId, school_id: schoolId, program: p, access, granted_by: by })))
  return r.error ? { error: r.error.message } : { ok: true }
}
