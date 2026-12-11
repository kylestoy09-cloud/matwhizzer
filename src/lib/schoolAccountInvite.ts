// An account for a school user, by email (Kyle 2026-12-11): an account that already exists keeps its password and is made
// a school account; a new one gets an invite to set a password. Used by Admin → User Profiles (head coaches) and the
// coach area's Users page (the school's other users).
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { sendAuthEmail } from '@/lib/authEmail'

type Db = ReturnType<typeof createSupabaseAdmin>
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function findOrInviteSchoolUser(db: Db, email: string, intro: string): Promise<{ userId: string; invited: boolean } | { error: string }> {
  let userId: string | null = null
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return { error: error.message }
    userId = data.users.find(u => u.email?.toLowerCase() === email)?.id ?? null
    if (data.users.length < 1000) break
  }
  let invited = false
  if (!userId) {
    const r = await sendAuthEmail({ type: 'invite', email, intro })
    if (r.error || !r.userId) return { error: r.error ?? 'Could not create the account' }
    userId = r.userId; invited = true
  }
  const { data: app } = await db.from('app_users').select('role').eq('id', userId).maybeSingle()
  if (app?.role === 'admin') return { error: 'That email is an admin account' }
  const { error } = await db.from('app_users').upsert({ id: userId, role: 'school' }, { onConflict: 'id' })
  if (error) return { error: error.message }
  return { userId, invited }
}
