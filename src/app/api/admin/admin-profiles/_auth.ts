// User Profiles is the owner's tool (Kyle only), and the account must still be an admin.
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'

export const SUPER_ADMIN_EMAIL = 'kyle.stoy09@gmail.com'

export async function checkSuperAdmin() {
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.email !== SUPER_ADMIN_EMAIL || !(await isAdminUser(user.id))) return null
  return user
}
