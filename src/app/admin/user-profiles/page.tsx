import { redirect } from 'next/navigation'
import { createSupabaseServer } from '@/lib/supabase/server'
import { UserProfilesClient } from './UserProfilesClient'

export const dynamic = 'force-dynamic'

const SUPER_ADMIN_EMAIL = 'kyle.stoy09@gmail.com'

// User Profiles (was Admin Profiles; Kyle 2026-12-11): three user levels — admin, school, user — and the message center
export default async function UserProfilesPage() {
  const supabase = await createSupabaseServer()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user || user.email !== SUPER_ADMIN_EMAIL) {
    redirect('/admin')
  }

  return (
    <div className="max-w-5xl mx-auto py-8 px-4">
      <h1 className="text-xl font-bold mb-1">User Profiles</h1>
      <p className="text-slate-500 text-sm mb-6">
        Three levels: Admins (the whole admin side), Schools (their own school only), Users (fans). Messages pop up for the people you send them to.
      </p>
      <UserProfilesClient />
    </div>
  )
}
