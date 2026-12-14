import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { ApprovalCenter } from './ApprovalCenter'

export const dynamic = 'force-dynamic'

// Admin Settings → Approval Center (Kyle 2026-12-14; was School Requests, the address is unchanged): School Requests,
// Parent Requests and School Access tabs, each with a message center.
export default async function Page() {
  if (!(await getAdminUser())) redirect('/admin/login')
  return <Suspense><ApprovalCenter /></Suspense>
}
