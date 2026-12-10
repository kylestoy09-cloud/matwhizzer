// The Aesthetic Tool's phone frame for the dual result (Kyle 2026-12-10: "in the aesthetic, show the mobile look so i can
// tell what it will look like on the phone"). The mock opens this page in a 390-px-wide frame, so the page's phone styles
// (Tailwind's below-sm) are the ones that show. Admins only: anyone else gets a 404. Outside /admin so the admin panel's
// own frame isn't drawn around it; not in the CDN-cached paths (next.config.ts), so nothing here is kept for others.
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import { DualResultCore } from '@/app/(site)/meets/_shared/DualResultCore'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function DualResultPhoneFrame({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || !(await isAdminUser(user.id))) notFound()
  const { id } = await searchParams
  if (!id) notFound()
  return (
    <div className="bg-white px-4 py-6">
      <DualResultCore id={id} preview={{ tight: true, joined: true }} />
    </div>
  )
}
