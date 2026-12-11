import { redirect } from 'next/navigation'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { SchoolContactsClient } from './SchoolContactsClient'

export const dynamic = 'force-dynamic'

// School Contacts (Kyle 2026-12-11, Admin Settings, universal): every school with an active program and its AD and coaches
export default async function Page() {
  if (!(await getAdminUser())) redirect('/admin/login')
  return <SchoolContactsClient />
}
