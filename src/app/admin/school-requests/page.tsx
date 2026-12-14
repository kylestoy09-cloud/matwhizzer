import { redirect } from 'next/navigation'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { SchoolRequestsClient } from './SchoolRequestsClient'
import { SchoolUploads } from './SchoolUploads'
import { AccountRequests } from './AccountRequests'
import { ParentDuals } from './ParentDuals'
import { ParentDualMonitor } from './ParentDualMonitor'
import { ParentScorers } from './ParentScorers'

export const dynamic = 'force-dynamic'

// Admin Settings → School Requests (Kyle 2026-12-11): coaches' logo/color changes to approve, history disputes to resolve
export default async function Page() {
  if (!(await getAdminUser())) redirect('/admin/login')
  return <><SchoolRequestsClient /><div className="max-w-5xl px-6 pb-10"><ParentDuals /><ParentDualMonitor /><ParentScorers /><SchoolUploads /><AccountRequests /></div></>
}
