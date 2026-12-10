// The Aesthetic Tool's phone frame for Head to Head (Kyle 2026-12-10: the team faceoff "needs a more mobile friendly
// option"): the real H2H page with the changes waiting on Kyle, opened by the mock in a 390-px frame so its phone styles show.
// Admins only (anyone else: 404); outside /admin (no admin frame drawn around it) and outside the CDN-cached paths.
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServer } from '@/lib/supabase/server'
import { isAdminUser } from '@/lib/auth/isAdminUser'
import H2HPage from '@/app/(site)/h2h/page'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function H2HPhoneFrame({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const sb = await createSupabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || !(await isAdminUser(user.id))) notFound()
  const { g } = await searchParams
  return <div className="bg-white"><H2HPage gender={g === 'F' ? 'F' : 'M'} preview={{ teamHeader: true }} /></div>
}
