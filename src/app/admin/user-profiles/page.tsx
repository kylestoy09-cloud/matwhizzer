import { redirect } from 'next/navigation'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { UserProfilesClient } from './UserProfilesClient'

export const dynamic = 'force-dynamic'

// User Profiles (was Admin Profiles; Kyle 2026-12-11): three user levels — admin, school, user — and the message center
export default async function UserProfilesPage() {
  // every admin (Kyle 2026-12-14: one admin level, the same access as his)
  if (!(await getAdminUser())) redirect('/admin/login')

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
